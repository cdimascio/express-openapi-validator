import Ajv, { ValidateFunction } from 'ajv';
import { NextFunction, Response } from 'express';
import { routeMatch } from '../framework/openapi.context';
import { Compilation, compileOnce } from './validator.cache';
import {
  compileWrapper,
  createValidationAjv,
  PendingConversions,
  pendingConversions,
} from '../framework/ajv';
import {
  BadRequest,
  BodySchema,
  NotFound,
  OpenAPIV3,
  OpenApiRequest,
  OpenApiRequestMetadata,
  ParametersSchema,
  RequestValidatorOptions,
  ValidateRequestOpts,
  ValidationSchema,
} from '../framework/types';
import { BodySchemaParser, BodySelection } from './parsers/body.parse';
import { RequestParameterMutator } from './parsers/req.parameter.mutator';
import {
  Schema,
  decodingSchema,
  needsOriginalValues,
  requiresContainer,
  scopedLocalSchema,
} from './parsers/schema.traverser';
import { ParametersSchemaParser } from './parsers/schema.parse';
import {
  ContentType,
  ajvErrorsToValidatorError,
  augmentAjvErrors,
} from './util';

type OperationObject = OpenAPIV3.OperationObject;
type ReferenceObject = OpenAPIV3.ReferenceObject;
type SecurityRequirementObject = OpenAPIV3.SecurityRequirementObject;
type SecuritySchemeObject = OpenAPIV3.SecuritySchemeObject;
type ApiKeySecurityScheme = OpenAPIV3.ApiKeySecurityScheme;
export class RequestValidator {
  private readonly bodyParsers = new WeakMap<OperationObject, BodySchemaParser>();
  private readonly middlewareCache = new Map<
    BodySelection,
    Compilation<ReturnType<RequestValidator['buildMiddleware']>>
  >();
  private apiDoc: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1;
  private ajv: Ajv;
  private ajvBody: Ajv;
  private constraintAjv?: Ajv;
  private requestOpts: ValidateRequestOpts = {};

  constructor(
    apiDoc: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1,
    private readonly options: RequestValidatorOptions = {},
  ) {
    this.apiDoc = apiDoc;
    // Examples not needed for validation
    delete this.apiDoc.components?.examples;
    this.requestOpts.allowUnknownQueryParameters =
      options.allowUnknownQueryParameters;

    this.ajv = createValidationAjv(
      apiDoc,
      {
        ...options,
        // Parameters always coerce, including array coercion when configured.
        coerceTypes: options.coerceTypes === 'array' ? 'array' : true,
        // A 3.1 parameter can describe a tuple prefix and its bounds in
        // separate schemas. Neither pass can require a closed tuple.
        strictTuples: apiDoc.openapi.startsWith('3.1.')
          ? false
          : options.strictTuples,
      },
      'request',
    );
    this.ajvBody = createValidationAjv(apiDoc, options, 'request');
  }

  public validate(
    req: OpenApiRequest,
    res: Response,
    next: NextFunction,
  ): void | Promise<void> {
    if (!req.openapi) {
      // this path was not found in open api and
      // this path is not defined under an openapi base path
      // skip it
      return next();
    }

    const openapi = routeMatch(req) ?? req.openapi;
    const path = openapi.expressRoute;
    const reqSchema = openapi.schema;
    let parser = this.bodyParsers.get(reqSchema);
    if (!parser) {
      parser = new BodySchemaParser(reqSchema);
      this.bodyParsers.set(reqSchema, parser);
    }

    // Only declared media types can create cache entries. Match every request
    // so unsupported types still fail after the cache is warm.
    const contentType = ContentType.from(req);
    const key = parser.parse(path, contentType);
    const middleware = compileOnce(this.middlewareCache, key, () =>
      this.buildMiddleware(path, reqSchema, key),
    );
    return middleware(req, res, next, contentType);
  }

  private warnUnknownQueryParametersKeyword(
    reqSchema: OperationObject,
  ): boolean {
    if (typeof reqSchema['x-allow-unknown-query-parameters'] === 'boolean') {
      console.warn(
        '"x-allow-unknown-query-parameters" is deprecated. Use "x-eov-allow-unknown-query-parameters"',
      );
    }
    return (
      reqSchema['x-allow-unknown-query-parameters'] ??
      this.requestOpts.allowUnknownQueryParameters
    );
  }

  private buildMiddleware(
    path: string,
    reqSchema: OperationObject,
    { schema: body, encoding }: BodySelection,
  ) {
    const apiDoc = this.apiDoc;
    const metadata = decodingSchema(apiDoc, body);
    const required =
      (reqSchema.requestBody as OpenAPIV3.RequestBodyObject)?.required === true;
    const binary = metadata?.format === 'binary';
    const structured = !binary && Object.keys(body).length > 0;
    const referencedObjects = this.referencedObjects(body, encoding);
    const schemaParser = new ParametersSchemaParser(this.ajv, apiDoc);
    const { parameters, resolvedParameterSchemas, constraints, contents } =
      schemaParser.parse(path, reqSchema.parameters);
    let validateConstraints: ValidateFunction;
    if (Object.keys(constraints).length) {
      // Allocate one additional Ajv instance only for 3.1 parameter references
      // with siblings that need validation after coercion.
      this.constraintAjv ??= createValidationAjv(
        apiDoc,
        {
          ...this.options,
          coerceTypes: false,
          strictTuples: false,
          useDefaults: false,
          removeAdditional: false,
        },
        'constraints',
      );
      validateConstraints = compileWrapper(
        this.constraintAjv,
        { properties: constraints },
        apiDoc,
      );
    }
    const is31 = apiDoc.openapi.startsWith('3.1.');
    const deferConversions =
      !!validateConstraints ||
      Object.values(parameters)
        .flatMap((location) => Object.values(location['properties'] ?? {}))
        .some((schema) => needsOriginalValues(apiDoc, is31, schema));
    const securityQueryParam = Security.queryParam(apiDoc, reqSchema);
    const validator = new Validator(
      apiDoc,
      parameters,
      resolvedParameterSchemas,
      binary ? {} : body,
      { general: this.ajv, body: this.ajvBody },
    );
    // Classify once here so that requests never traverse the schema.
    const { schemaEnv } = validator.validatorGeneral;
    for (const { field, name } of contents) {
      const schema = parameters[field].properties[name];
      if (requiresContainer(this.ajv, schemaEnv, schema, is31)) {
        resolvedParameterSchemas[field].jsonContainers ??= new Set<string>();
        resolvedParameterSchemas[field].jsonContainers.add(name);
      }
    }

    const allowUnknownQueryParameters = !!(
      reqSchema['x-eov-allow-unknown-query-parameters'] ??
      this.warnUnknownQueryParametersKeyword(reqSchema)
    );

    const arrayProperties = RequestParameterMutator.deepObjectArrays(
      apiDoc,
      reqSchema.parameters,
    );
    const knownQueryParams = allowUnknownQueryParameters
      ? undefined
      : this.knownQueryParams(
          validator.allSchemaProperties.query,
          securityQueryParam,
        );

    return (
      req: OpenApiRequest,
      res: Response,
      next: NextFunction,
      contentType: ContentType,
    ): void => {
      const openapi = <OpenApiRequestMetadata>req.openapi;
      const pathParams = Object.keys(openapi.pathParams);
      const hasPathParams = pathParams.length > 0;

      if (hasPathParams) {
        // handle wildcard path param syntax
        if (openapi.expressRoute.endsWith('*')) {
          // if we have an express route /data/:p*, we require a path param, p
          // if the p param is empty, the user called /p which is not found
          // if it was found, it would match a different route
          if (pathParams.filter((p) => openapi.pathParams[p]).length === 0) {
            throw new NotFound({
              path: req.path,
              message: 'not found',
            });
          }
        }
        req.params = openapi.pathParams ?? req.params;
      }
      // HACK for express 5, temporarily make req.query mutable
      const reqQueryDescriptor = Object.getOwnPropertyDescriptor(req, 'query');
      Object.defineProperty(req, 'query', {
        writable: true,
        value: req.query,
      });
      const schemaProperties = validator.allSchemaProperties;
      const mutator = new RequestParameterMutator(
        this.ajv,
        apiDoc,
        path,
        schemaProperties,
        arrayProperties,
      );

      mutator.modifyRequest(req);

      if (knownQueryParams) {
        this.processQueryParam(
          req.query,
          schemaProperties.query,
          knownQueryParams.names,
          knownQueryParams.schemas,
        );
      }

      if (contentType.mediaType === 'multipart/form-data') {
        // make req.body {}
        req.body ??= {};
        this.multipartNested(req, metadata, referencedObjects);
      }

      // HACK for express 5, Restore the original descriptor
      if (reqQueryDescriptor) {
        Object.defineProperty(req, 'query', reqQueryDescriptor);
      }

      const cookies = req.cookies
        ? {
            ...req.cookies,
            ...req.signedCookies,
          }
        : undefined;

      // Express 4 can supply {} even when no parser consumed the stream.
      // A parsed JSON {} has bytes and has reached the end of the stream.
      const length = req.headers['content-length'];
      const absent =
        req.body === undefined ||
        ((length === '0' || req.readableEnded === false) &&
          req.body?.constructor === Object &&
          !Object.keys(req.body).length);
      // A supplied JSON body still needs validation when optional. Preserve
      // raw streams for media types without a structured parser.
      const hasBytes = length
        ? length !== '0'
        : !!req.headers['transfer-encoding'];
      const missing =
        absent &&
        (hasBytes
          ? structured &&
            (metadata.required?.length ||
              contentType.mediaType?.endsWith('/json') ||
              contentType.mediaType?.endsWith('+json'))
          : required);
      const data = {
        query: req.query ?? {},
        headers: req.headers,
        params: req.params,
        cookies,
        // Preserve field-level errors for required bodies and multipart forms.
        body:
          absent && !missing && contentType.mediaType !== 'multipart/form-data'
            ? undefined
            : req.body,
      };

      const discriminator =
        data.body == null ? undefined : body?.['_discriminator'];
      const discriminatorValidator = this.discriminatorValidator(
        req,
        discriminator,
      );

      const validatorBody = discriminatorValidator ?? validator.validatorBody;
      const conversions = deferConversions ? new PendingConversions() : undefined;
      if (conversions) data[pendingConversions] = conversions;
      const valid = validator.validatorGeneral(data);
      const constraintErrors =
        valid && validateConstraints && !validateConstraints(data)
          ? validateConstraints.errors
          : null;
      // Body deserializers must assign directly after the parameter pass.
      if (conversions) delete data[pendingConversions];
      if (valid && !constraintErrors && conversions) {
        conversions.apply();
      }
      const validBody = validatorBody(
        discriminatorValidator ? data.body : data,
      );

      if (valid && !constraintErrors && validBody && !missing) {
        next();
      } else {
        const errors = augmentAjvErrors(
          []
            .concat(validator.validatorGeneral.errors ?? [])
            .concat(constraintErrors ?? [])
            .concat(
              validBody && missing ? missingBodyError : validatorBody.errors ?? [],
            ),
        );
        const err = ajvErrorsToValidatorError(400, errors);
        const message = this.ajv.errorsText(errors, { dataVar: 'request' });
        const error: BadRequest = new BadRequest({
          path: req.path,
          message: message,
        });
        error.errors = err.errors;
        throw error;
      }
    };
  }

  // Find the fields that reference an object and are sent as JSON, which is the
  // default for objects. Leave referenced arrays alone: with coerceTypes: 'array'
  // their text can be a valid item. Resolve once while compiling an operation,
  // never per request. Start from the original body schema, since a merged
  // decoding schema may have lost the resource of a referenced property.
  private referencedObjects(
    body: BodySchema,
    encoding: BodySelection['encoding'],
  ): Set<string> | undefined {
    const is31 = this.apiDoc.openapi.startsWith('3.1.');
    const root = scopedLocalSchema(this.apiDoc, body as Schema, is31);
    const names = new Set<string>();
    for (const [key, schema] of Object.entries(root?.schema.properties ?? {})) {
      if (!schema?.$ref) continue;
      if (!allowsJson(encoding?.[key]?.contentType ?? 'application/json'))
        continue;
      const target = scopedLocalSchema(root.resource, schema, is31);
      if (target?.schema.type === 'object') names.add(key);
    }
    return names.size ? names : undefined;
  }

  private multipartNested(
    req,
    metadata,
    referencedObjects: Set<string> | undefined,
  ) {
    if (!req.body) {
      return;
    }

    Object.keys(req.body).forEach((key) => {
      const value = req.body[key];
      // TODO: Add support for oneOf, anyOf, allOf as the body schema
      const type = metadata?.properties?.[key]?.type;
      if (['array', 'object'].includes(type)) {
        try {
          req.body[key] = JSON.parse(value);
        } catch (e) {
          // NOOP
        }
      } else if (
        referencedObjects?.has(key) &&
        typeof value === 'string' &&
        jsonObject.test(value)
      ) {
        try {
          req.body[key] = JSON.parse(value);
        } catch (e) {
          // NOOP
        }
      }
    });
    return null;
  }

  private discriminatorValidator(req, discriminator) {
    if (discriminator) {
      const { options, property, validators } = discriminator;
      const discriminatorValue = req.body[property]; // TODO may not always be in this position
      if (options.find((o) => o.option === discriminatorValue)) {
        return validators[discriminatorValue];
      } else {
        throw new BadRequest({
          path: req.path,
          message: `'${property}' must be equal to one of the allowed values: ${options
            .map((o) => o.option)
            .join(', ')}.`,
        });
      }
    }
    return null;
  }

  private knownQueryParams(schema, securityParams: string[]) {
    const properties = schema.properties ?? {};
    const names = new Set(Object.keys(properties));
    for (const name of securityParams) names.add(name);
    return { names, schemas: Object.values<OpenAPIV3.SchemaObject>(properties) };
  }

  private processQueryParam(
    query: object,
    schema,
    knownQueryParams: ReadonlySet<string>,
    schemas: readonly OpenAPIV3.SchemaObject[],
  ) {
    // The names are fixed, but req.openapi.schema exposes live parameter schemas.
    for (const prop of schemas) {
      if (prop.type === 'object' && prop.additionalProperties) return;
    }
    const queryParams = Object.keys(query);
    const allowedEmpty = schema.allowEmptyValue;
    for (const q of queryParams) {
      if (!knownQueryParams.has(q)) {
        throw new BadRequest({
          path: `/query/${q}`,
          message: `Unknown query parameter '${q}'`,
        });
      } else if (!allowedEmpty?.has(q) && (query[q] === '' || null)) {
        const path = `/query/${q}`;
        const message = `Empty value found for query parameter '${q}'`;
        throw new BadRequest({
          path,
          message,
          errors: [{ path, message, errorCode: 'empty.openapi.validation' }],
        });
      }
    }
  }
}

const jsonMediaType = /^(\*\/\*|application\/\*|[^/]+\/([^/]+\+)?json)$/;

// An encoding can list several media types or use a wildcard. Remove quoted
// parameter values before splitting the list, since they can hold a comma.
function allowsJson(contentType: string): boolean {
  return contentType
    .replace(/"(\\.|[^"\\])*"?/g, '')
    .split(',')
    .some((type) => jsonMediaType.test(ContentType.fromString(type).mediaType));
}

// Other text, except null, never holds an object, so do not try to parse it.
const jsonObject = /^\s*(\{|null\s*$)/;

// Match the normal Ajv wrapper error, including its /body instance path.
const missingBodyError = {
  keyword: 'required',
  instancePath: '',
  schemaPath: '#/required',
  params: { missingProperty: 'body' },
  message: "must have required property 'body'",
};

class Validator {
  readonly schemaGeneral: object;
  readonly validatorGeneral: ValidateFunction;
  readonly validatorBody: ValidateFunction;
  readonly allSchemaProperties: ValidationSchema;

  constructor(
    apiDoc: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1,
    parametersSchema: ParametersSchema,
    resolvedParameterSchemas: ParametersSchema,
    bodySchema: BodySchema,
    ajv: {
      general: Ajv;
      body: Ajv;
    },
  ) {
    this.schemaGeneral = this._schemaGeneral(parametersSchema);
    this.allSchemaProperties = {
      ...resolvedParameterSchemas,
      body: bodySchema,
    };
    // The middleware cache owns these validators. Registering string keys
    // with Ajv would share a namespace with user-defined schema IDs.
    this.validatorGeneral = compileWrapper(
      ajv.general,
      this.schemaGeneral,
      apiDoc,
    );
    this.validatorBody = compileWrapper(
      ajv.body,
      {
        properties: {
          query: {},
          headers: {},
          params: {},
          cookies: {},
          body: bodySchema,
        },
      },
      apiDoc,
    );
  }

  private _schemaGeneral(parameters: ParametersSchema): object {
    // $schema: "http://json-schema.org/draft-04/schema#",
    return {
      required: ['query', 'headers', 'params'],
      properties: { ...parameters, body: {} },
    };
  }
}

class Security {
  public static queryParam(
    apiDocs: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1,
    schema: OperationObject,
  ): string[] {
    const hasPathSecurity = schema.security
      ? schema.security.length > 0
      : false;
    const hasRootSecurity = apiDocs.security
      ? apiDocs.security.length > 0
      : false;

    let usedSecuritySchema: SecurityRequirementObject[] = [];
    if (hasPathSecurity) {
      usedSecuritySchema = schema.security;
    } else if (hasRootSecurity) {
      // if no security schema for the path, use top-level security schema
      usedSecuritySchema = apiDocs.security;
    }

    const securityQueryParameter = this.getSecurityQueryParams(
      usedSecuritySchema,
      apiDocs.components?.securitySchemes,
    );
    return securityQueryParameter;
  }

  private static getSecurityQueryParams(
    usedSecuritySchema: SecurityRequirementObject[],
    securitySchema: { [key: string]: ReferenceObject | SecuritySchemeObject },
  ): string[] {
    return usedSecuritySchema && securitySchema
      ? usedSecuritySchema
          .filter((obj) => Object.entries(obj).length !== 0)
          .map((sec) => {
            const securityKey = Object.keys(sec)[0];
            return <SecuritySchemeObject>securitySchema[securityKey];
          })
          .filter((sec) => sec?.type === 'apiKey' && sec?.in == 'query')
          .map((sec: ApiKeySecurityScheme) => sec.name)
      : [];
  }
}
