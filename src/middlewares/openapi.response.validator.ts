import { RequestHandler } from 'express';
import Ajv, { ValidateFunction, Options } from 'ajv';
import mung from '../framework/modded.express.mung';
import { routeMatch } from '../framework/openapi.context';
import { Compilation, compileOnce } from './validator.cache';
import { compileWrapper, createValidationAjv, immutableTarget } from '../framework/ajv';
import {
  augmentAjvErrors,
  ajvErrorsToValidatorError,
  findResponseContent,
  indexResponseContent,
} from './util';
import {
  OpenAPIV3,
  OpenApiRequest,
  OpenApiRequestMetadata,
  InternalServerError,
  ValidateResponseOpts,
} from '../framework/types';
import * as mediaTypeParser from 'media-typer';
import * as contentTypeParser from 'content-type';

interface ValidateResult {
  validators: { [key: string]: ValidateFunction };
  body: object;
  statusCode: number;
  path: string;
  accepts: string[];
}
export class ResponseValidator {
  private ajvBody: Ajv;
  private spec: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1;
  private readonly validatorsCache = new Map<
    OpenAPIV3.ResponsesObject,
    Compilation<{ [key: string]: ValidateFunction }>
  >();
  // Each compiled status owns its declarations. Never cache incoming headers.
  private readonly responseContent = new WeakMap<
    object,
    { types: string[]; index: Map<string, string> }
  >();
  private eovOptions: ValidateResponseOpts;
  private serial: number;

  constructor(
    openApiSpec: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1,
    options: Options = {},
    eovOptions: ValidateResponseOpts = {},
    serial: number = -1,
  ) {
    this.spec = openApiSpec;
    this.ajvBody = createValidationAjv(openApiSpec, options, 'response');
    this.eovOptions = eovOptions;
    this.serial = serial;

    // This is a pseudo-middleware function. It doesn't get registered with
    // express via `use`
    (<any>mung).onError = (err, req, res, next) => {
      return next(err);
    };
  }

  public validate(owned?: WeakSet<OpenApiRequestMetadata>): RequestHandler {
    return mung.json((body, req, res) => {
      const openapi = owned ? routeMatch(req) : req.openapi;
      // A later legacy match replaces only the public metadata.
      if (req.openapi?.serial !== this.serial) return body;
      if (openapi && (!owned || owned.has(openapi))) {
        // instead of openapi.schema, use openapi._responseSchema to get the response copy
        const responses: OpenAPIV3.ResponsesObject = (<any>openapi)
          ._responseSchema?.responses;

        const validators = this._getOrBuildValidator(req, responses);
        const path = req.originalUrl;
        const statusCode = res.statusCode;
        const contentType = res.getHeaders()['content-type'];
        const accept = req.headers['accept'];
        // ir response has a content type use it, else use accept headers
        const accepts: [string] = contentType
          ? [contentType]
          : accept
          ? accept.split(',').map((h) => h.trim())
          : [];

        try {
          return this._validate({
            validators,
            body,
            statusCode,
            path,
            accepts, // return 406 if not acceptable
          });
        } catch (err) {
          // If a custom error handler was provided, we call that
          if (err instanceof InternalServerError && this.eovOptions.onError) {
            this.eovOptions.onError(err, body, req);
          } else {
            // No custom error handler, or something unexpected happen.
            throw err;
          }
        }
      }
      return body;
    });
  }

  // TODO public for test only - fix me
  // Each operation already contains all response statuses and media types.
  public _getOrBuildValidator(
    _req: OpenApiRequest,
    responses: OpenAPIV3.ResponsesObject,
  ): { [key: string]: ValidateFunction } {
    // Downstream middleware can change req.method before res.json runs.
    return compileOnce(this.validatorsCache, responses, () =>
      this.buildValidators(responses),
    );
  }

  // TODO public for test only - fix me
  public _validate({
    validators,
    body,
    statusCode,
    path,
    accepts, // optional
  }: ValidateResult): object | void {
    const status = statusCode ?? 'default';
    const statusXX = status.toString()[0] + 'XX';
    let svalidator;
    if (status in validators) {
      svalidator = validators[status];
    } else if (statusXX in validators) {
      svalidator = validators[statusXX];
    } else if (validators.default) {
      svalidator = validators.default;
    } else {
      throw new InternalServerError({
        path: path,
        message: `no schema defined for status code '${status}' in the openapi spec`,
      });
    }

    let content = this.responseContent.get(svalidator);
    if (!content) {
      const types = Object.keys(svalidator);
      content = { types, index: indexResponseContent(types) };
      this.responseContent.set(svalidator, content);
    }
    const contentType =
      findResponseContent(accepts, content.types, content.index) || content.types[0];

    if (content.types.length === 0) {
      // spec specifies no content for this response
      if (body !== undefined) {
        // response contains content/body
        throw new InternalServerError({
          path: '/response',
          message: 'response should NOT have a body',
        });
      }
      // response contains no content/body so OK
      return;
    }

    if (!contentType) {
      // not contentType inferred, assume valid
      console.warn('no contentType found');
      return;
    }

    const validator = svalidator[contentType];

    if (!validator) {
      // no validator found, assume valid
      console.warn('no validator found');
      return;
    }

    if (body === undefined || body === null) {
      throw new InternalServerError({
        path: '/response',
        message: 'response body required.',
      });
    }

    // CHECK If Content-Type is validatable
    try {
      if (!this.canValidateContentType(contentType)) {
        console.warn('Cannot validate content type', contentType);
        // assume valid
        return;
      }
    } catch (e) {
      // Do nothing. Move on and validate response
    }

    let validatedBody = body;
    let valid: boolean;
    let cloned = false;
    const immutableTargets = new Set<object>();
    const immutablePrototypes = new Set<object>();

    // Sloppy-mode Ajv options (`removeAdditional`, `coerceTypes`) silently skip
    // frozen properties instead of throwing, so clone immutable inputs up front
    // when those options are enabled.
    if (
      (this.ajvBody.opts.removeAdditional || this.ajvBody.opts.coerceTypes) &&
      containsImmutableObject(
        validatedBody,
        new WeakSet(),
        immutablePrototypes,
        immutableTargets,
        true,
      )
    ) {
      validatedBody = cloneMutable(
        validatedBody,
        new WeakMap(),
        immutableTargets,
        immutablePrototypes,
      ) as object;
      cloned = true;
    }

    while (true) {
      try {
        valid = validator({
          response: validatedBody,
        });
        break;
      } catch (err) {
        if (!(err instanceof TypeError)) throw err;
        const target = (err as TypeError & { [immutableTarget]?: object })[
          immutableTarget
        ];
        if (target) {
          if (immutableTargets.has(target)) throw err;
          immutableTargets.add(target);
          const proto = Object.getPrototypeOf(target);
          if (
            proto &&
            proto !== Object.prototype &&
            proto !== Array.prototype
          ) {
            immutablePrototypes.add(proto);
          }
        } else if (
          cloned ||
          !containsImmutableObject(
            validatedBody,
            new WeakSet(),
            immutablePrototypes,
          )
        ) {
          throw err;
        }
        validatedBody = cloneMutable(
          validatedBody,
          new WeakMap(),
          immutableTargets,
          immutablePrototypes,
        ) as object;
        cloned = true;
      }
    }

    if (!valid) {
      const errors = augmentAjvErrors(validator.errors);
      const message = this.ajvBody.errorsText(errors, {
        dataVar: '', // responses
      });
      throw new InternalServerError({
        path: path,
        errors: ajvErrorsToValidatorError(500, errors).errors,
        message: message,
      });
    }

    if (cloned) {
      return validatedBody;
    }
  }

  /**
   * Build a map of response name to response validator, for the set of responses
   * defined on the current endpoint
   * @param responses
   * @returns a map of validators
   */
  private buildValidators(responses: OpenAPIV3.ResponsesObject): {
    [key: string]: ValidateFunction;
  } {
    const validationTypes = (response) => {
      if (!response.content) {
        return ['no_content'];
      }
      if (typeof response.content !== 'object') {
        return [];
      }
      const types: string[] = [];
      for (let contentType of Object.keys(response.content)) {
        try {
          if (this.canValidateContentType(contentType)) {
            if (
              response.content[contentType] &&
              response.content[contentType].schema
            ) {
              types.push(contentType);
            }
          }
        } catch (e) {
          // Handle wildcards
          if (
            response.content[contentType].schema &&
            (contentType === '*/*' ||
              new RegExp(/^[a-z]+\/\*$/).test(contentType))
          ) {
            types.push(contentType);
          }
        }
      }

      return types;
    };

    const responseSchemas = {};
    for (const [name, resp] of <any[]>Object.entries(responses)) {
      let tmpResponse = resp;
      if (tmpResponse.$ref) {
        // resolve top level response $ref
        const id = tmpResponse.$ref.replace(/^.+\//i, '');
        tmpResponse = this.spec.components?.responses?.[id];
      }
      const response = tmpResponse;
      const types = validationTypes(response);

      for (const mediaTypeToValidate of types) {
        if (!mediaTypeToValidate) {
          // TODO support content other than JSON
          // don't validate
          // assume is valid
          continue;
        } else if (mediaTypeToValidate === 'no_content') {
          responseSchemas[name] = {};
          continue;
        }
        const schema = response.content[mediaTypeToValidate].schema;

        responseSchemas[name] = {
          ...responseSchemas[name],
          [mediaTypeToValidate]: {
            // $schema: 'http://json-schema.org/schema#',
            // $schema: "http://json-schema.org/draft-04/schema#",
            type: 'object',
            properties: {
              response: schema,
            },
          },
        };
      }
    }

    const validators = {};
    for (const [code, contentTypeSchemas] of Object.entries(responseSchemas)) {
      if (Object.keys(contentTypeSchemas).length === 0) {
        validators[code] = {};
      }
      for (const contentType of Object.keys(contentTypeSchemas)) {
        const schema = contentTypeSchemas[contentType];
        const validator = compileWrapper(this.ajvBody, schema, this.spec);
        validators[code] = {
          ...validators[code],
          [contentType]: validator,
        };
      }
    }
    return validators;
  }

  /**
   * Checks if specific Content-Type is validatable
   * @param contentType
   * @returns boolean
   * @throws error on invalid content type format
   */
  private canValidateContentType(contentType: string): boolean {
    const contentTypeParsed = contentTypeParser.parse(contentType);
    const mediaTypeParsed = mediaTypeParser.parse(contentTypeParsed.type);

    return (
      mediaTypeParsed.subtype === 'json' || mediaTypeParsed.suffix === 'json'
    );
  }
}

function isBuiltInOrOpaque(val: object): boolean {
  return (
    val instanceof Date ||
    val instanceof RegExp ||
    val instanceof Map ||
    val instanceof Set ||
    val instanceof Promise ||
    val instanceof WeakMap ||
    val instanceof WeakSet ||
    ArrayBuffer.isView(val) ||
    val instanceof ArrayBuffer ||
    val instanceof Error
  );
}

function isPlainOrArray(val: object): boolean {
  if (Array.isArray(val)) return true;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function containsImmutableObject(
  value: unknown,
  seen = new WeakSet<object>(),
  immutablePrototypes?: Set<object>,
  immutableTargets?: Set<object>,
  isRoot = false,
): boolean {
  if (value === null || typeof value !== 'object') return false;
  if (seen.has(value)) return false;
  seen.add(value);
  if (isBuiltInOrOpaque(value)) return false;
  const plainOrArray = isPlainOrArray(value);
  if (!Object.isExtensible(value) || Object.isFrozen(value)) {
    if (!plainOrArray && isRoot) immutableTargets?.add(value);
    return true;
  }

  const keys = plainOrArray ? Reflect.ownKeys(value) : Object.keys(value);
  const record = value as Record<PropertyKey, unknown>;
  for (const key of keys) {
    if (Array.isArray(value) && key === 'length') continue;
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc) continue;
    if ('value' in desc) {
      if (desc.writable === false || desc.configurable === false) {
        if (!plainOrArray && isRoot) immutableTargets?.add(value);
        return true;
      }
      if (containsImmutableObject(desc.value, seen, immutablePrototypes)) {
        return true;
      }
    } else {
      if (!desc.set) {
        if (!plainOrArray && isRoot) immutableTargets?.add(value);
        return true;
      }
      if (
        desc.get &&
        containsImmutableObject(record[key], seen, immutablePrototypes)
      ) {
        return true;
      }
    }
  }

  if (!plainOrArray) {
    let proto = Object.getPrototypeOf(value);
    while (proto && proto !== Object.prototype && proto !== Array.prototype) {
      if (!Object.isExtensible(proto) || Object.isFrozen(proto)) {
        immutablePrototypes?.add(proto);
        return true;
      }
      for (const key of Object.getOwnPropertyNames(proto)) {
        if (key === 'constructor') continue;
        const desc = Object.getOwnPropertyDescriptor(proto, key);
        if (
          desc &&
          'value' in desc &&
          typeof desc.value !== 'function' &&
          (desc.writable === false || desc.configurable === false)
        ) {
          immutablePrototypes?.add(proto);
          return true;
        }
      }
      proto = Object.getPrototypeOf(proto);
    }
  }

  return false;
}

function copyMutableProps(
  source: object,
  target: object,
  keys: PropertyKey[],
  seen: WeakMap<object, unknown>,
  immutableTargets: Set<object>,
  immutablePrototypes: Set<object>,
  skipFunctions: boolean,
  receiver: object = source,
  forceNonEnumerable = false,
): void {
  const record = receiver as Record<PropertyKey, unknown>;
  for (const key of keys) {
    if (Array.isArray(source) && key === 'length') continue;
    if (Object.prototype.hasOwnProperty.call(target, key)) continue;
    const desc = Object.getOwnPropertyDescriptor(source, key);
    if (!desc) continue;
    if (skipFunctions && 'value' in desc && typeof desc.value === 'function') {
      continue;
    }
    if ('value' in desc || desc.get) {
      Object.defineProperty(target, key, {
        value: cloneMutable(
          'value' in desc && receiver === source ? desc.value : record[key],
          seen,
          immutableTargets,
          immutablePrototypes,
        ),
        writable: true,
        enumerable: forceNonEnumerable ? false : desc.enumerable,
        configurable: true,
      });
    }
  }
}

function cloneMutable(
  value: unknown,
  seen = new WeakMap<object, unknown>(),
  immutableTargets = new Set<object>(),
  immutablePrototypes = new Set<object>(),
): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (isBuiltInOrOpaque(value)) return value;

  const proto = Object.getPrototypeOf(value);
  const plainOrArray = isPlainOrArray(value);
  const includeInherited =
    immutableTargets.has(value) || (!!proto && immutablePrototypes.has(proto));

  if (!plainOrArray && !includeInherited) {
    // Preserve custom class instances (e.g. Symbol keys or #private fields)
    // when they were not themselves the failing mutation target.
    return value;
  }

  const copy = Array.isArray(value)
    ? new Array(value.length)
    : Object.create(proto);
  seen.set(value, copy);

  copyMutableProps(
    value,
    copy,
    Reflect.ownKeys(value),
    seen,
    immutableTargets,
    immutablePrototypes,
    false,
  );

  if (includeInherited) {
    let curProto = proto;
    while (
      curProto &&
      curProto !== Object.prototype &&
      curProto !== Array.prototype
    ) {
      copyMutableProps(
        curProto,
        copy,
        Object.keys(curProto),
        seen,
        immutableTargets,
        immutablePrototypes,
        true,
        value,
      );
      const getterKeys = Object.getOwnPropertyNames(curProto).filter((k) => {
        if (k === 'constructor') return false;
        const d = Object.getOwnPropertyDescriptor(curProto, k);
        return Boolean(d?.get && !d.set);
      });
      copyMutableProps(
        curProto,
        copy,
        getterKeys,
        seen,
        immutableTargets,
        immutablePrototypes,
        true,
        value,
        true,
      );
      curProto = Object.getPrototypeOf(curProto);
    }
  }

  return copy;
}
