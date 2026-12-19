import { OpenAPIV3, ParametersSchema, BadRequest } from '../../framework/types';
import { dereferenceParameter, normalizeParameter } from './util';
import Ajv from 'ajv';

const PARAM_TYPE = {
  query: 'query',
  header: 'headers',
  path: 'params',
  cookie: 'cookies',
};

type Parameter = OpenAPIV3.ReferenceObject | OpenAPIV3.ParameterObject;

// OpenAPI 3.0 Reference Objects ignore sibling fields. In 3.1 a schema
// can add constraints alongside $ref, but nullable is a 3.0-only keyword.
function parameterSchemas(
  parameter: OpenAPIV3.ParameterObject,
  schema: OpenAPIV3.SchemaObject,
  openapi: string,
): { validation: object; constraints?: object } {
  const ref = parameter.schema?.['$ref'];
  if (!ref) return { validation: schema };
  if (openapi.startsWith('3.0.')) {
    return { validation: { $ref: ref, default: schema.default } };
  }

  const {
    $ref,
    nullable,
    default: defaultValue = schema.default,
    ...siblings
  } = parameter.schema as OpenAPIV3.SchemaObject & OpenAPIV3.ReferenceObject;
  const target = { $ref, default: defaultValue };
  if (!Object.keys(siblings).length) return { validation: target };

  // Let a typed target coerce once. Ajv would otherwise coerce again in
  // each alternative, even changing the value delivered to the route.
  const typed = ['type', 'allOf', 'oneOf', 'anyOf', 'x-eov-type'].some(
    (key) => schema[key] !== undefined,
  );
  if (!typed) return { validation: { ...target, ...siblings } };

  // Unevaluated locations depend on annotations produced by the target.
  const evaluated =
    'unevaluatedProperties' in siblings || 'unevaluatedItems' in siblings;
  return {
    validation: target,
    constraints: evaluated ? { $ref, ...siblings } : siblings,
  };
}

export class ParametersSchemaParser {
  private _ajv: Ajv;
  private _apiDocs: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1;

  constructor(
    ajv: Ajv,
    apiDocs: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1,
  ) {
    this._ajv = ajv;
    this._apiDocs = apiDocs;
  }

  public parse(path: string, parameters: Parameter[] = []) {
    const resolvedParameterSchemas: ParametersSchema = {
      query: {},
      headers: {},
      params: {},
      cookies: {},
    };
    const constraints: Record<string, { properties: Record<string, object> }> =
      {};
    const schemas = { query: {}, headers: {}, params: {}, cookies: {} };

    parameters.forEach((p) => {
      const parameter = dereferenceParameter(this._apiDocs, p);

      this.validateParameterType(path, parameter);

      const reqField = PARAM_TYPE[parameter.in];
      const { name, schema } = normalizeParameter(this._ajv, parameter);

      if (!schemas[reqField].properties) {
        resolvedParameterSchemas[reqField] = { properties: {} };
        schemas[reqField] = {
          type: 'object',
          properties: {},
        };
      }

      // Keep identified resources in their original location. Ajv reads
      // defaults from the immediate property, while mutation needs the target.
      resolvedParameterSchemas[reqField].properties[name] = schema;
      const parsed = parameterSchemas(parameter, schema, this._apiDocs.openapi);
      schemas[reqField].properties[name] = parsed.validation;
      if (parsed.constraints) {
        constraints[reqField] ??= { properties: {} };
        constraints[reqField].properties[name] = parsed.constraints;
      }
      if (reqField === 'query' && parameter.allowEmptyValue) {
        if (!schemas[reqField].allowEmptyValue) {
          schemas[reqField].allowEmptyValue = new Set<string>();
        }
        schemas[reqField].allowEmptyValue.add(name);
      }
      if (parameter.required) {
        if (!schemas[reqField].required) {
          schemas[reqField].required = [];
        }
        schemas[reqField].required.push(name);
      }
    });

    for (const field of Object.keys(schemas)) {
      resolvedParameterSchemas[field] = {
        ...schemas[field],
        ...resolvedParameterSchemas[field],
      };
    }
    return { parameters: schemas, resolvedParameterSchemas, constraints };
  }

  private validateParameterType(
    path: string,
    parameter: OpenAPIV3.ParameterObject,
  ): void {
    const isKnownType = PARAM_TYPE[parameter.in];
    if (!isKnownType) {
      const message = `Parameter 'in' has incorrect value '${parameter.in}' for [${parameter.name}]`;
      throw new BadRequest({ path: path, message: message });
    }

    const hasSchema = () => {
      const contentType =
        parameter.content && Object.keys(parameter.content)[0];
      return !parameter.schema || !parameter.content?.[contentType]?.schema;
    };

    if (!hasSchema()) {
      const message = `No available parameter in 'schema' or 'content' for [${parameter.name}]`;
      throw new BadRequest({ path: path, message: message });
    }
  }
}
