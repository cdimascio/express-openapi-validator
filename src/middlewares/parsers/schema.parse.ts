import { decodingSchema, Schema } from './schema.traverser';
import { OpenAPIV3, ParametersSchema, BadRequest } from '../../framework/types';
import {
  dereferenceParameter,
  normalizeParameter,
  parameterDefault,
} from './util';
import Ajv from 'ajv';

const PARAM_TYPE = {
  query: 'query',
  header: 'headers',
  path: 'params',
  cookie: 'cookies',
};

type Parameter = OpenAPIV3.ReferenceObject | OpenAPIV3.ParameterObject;

// A type on the container does not coerce its children. Apply explicit
// sibling types before the target checks limits, without running alternatives
// twice or changing types already chosen by the target.
function siblingTypes(ajv: Ajv, target, siblings) {
  if (!siblings || typeof siblings !== 'object') return;
  const type =
    siblings.type ??
    (siblings.$ref && ajv.getSchema(siblings.$ref)?.schema?.['type']);
  const types: Record<string, unknown> = {};
  if (
    type &&
    (!target?.type || Array.isArray(target.type)) &&
    !target?.['x-eov-type']
  ) {
    types.type = type;
  }
  if (Array.isArray(siblings.prefixItems)) {
    // Retain the prefix length so items only coerces the remaining entries.
    types.prefixItems = siblings.prefixItems.map((item, i) =>
      siblingTypes(ajv, target?.prefixItems?.[i] ?? target?.items, item) ?? {},
    );
  }
  if (siblings.items && typeof siblings.items === 'object') {
    const items = siblingTypes(ajv, target?.items, siblings.items);
    if (items) types.items = items;
  }
  if (siblings.properties) {
    const properties = Object.create(null);
    for (const [key, schema] of Object.entries(siblings.properties)) {
      const child = siblingTypes(ajv, target?.properties?.[key], schema);
      if (child) properties[key] = child;
    }
    if (Object.keys(properties).length) {
      types.properties = properties;
      // Only the full schema can decide which properties are additional.
      if (ajv.opts.removeAdditional === 'all')
        types.patternProperties = { '.*': {} };
    }
  }
  return Object.keys(types).length ? types : undefined;
}

// Ajv can re-coerce a scalar in each anyOf branch, even stripping
// leading zeros from strings. Coerce a single explicit scalar type once
// and check the entire reference and its siblings without coercion.
function narrowedScalar(target, sibling) {
  const type = sibling?.type;
  if (!type || !target?.anyOf || target['x-eov-req-serdes']) return;
  const scalar = Array.isArray(type) ? type.filter((t) => t !== 'null') : [type];
  if (
    scalar.length === 1 &&
    ['integer', 'number', 'boolean', 'string'].includes(scalar[0]) &&
    target.anyOf.every((branch) => branch?.type && !branch['x-eov-req-serdes'])
  ) {
    return { type };
  }
}

// Only bypass the coercing reference for simple containers whose every
// value is narrowed. Leave defaults, transforms and mixed shapes alone.
function narrowedAnyOf(target, sibling) {
  if (target.anyOf) return narrowedScalar(target, sibling);
  if (
    target.type === 'array' &&
    sibling.items &&
    Object.keys(target).every((key) => key === 'type' || key === 'items')
  ) {
    const items = narrowedScalar(target.items, sibling.items);
    if (items) return { type: 'array', items };
  }
  if (
    target.type === 'object' &&
    target.properties &&
    sibling.properties &&
    Object.keys(target).every((key) => key === 'type' || key === 'properties')
  ) {
    const keys = Object.keys(target.properties);
    if (!keys.length || keys.length !== Object.keys(sibling.properties).length) return;
    const properties = Object.create(null);
    for (const key of keys) {
      const child = target.properties[key];
      const narrowed = narrowedScalar(child, sibling.properties[key]);
      if (!narrowed || child.default !== undefined) return;
      properties[key] = narrowed;
    }
    return { type: 'object', properties };
  }
}

// Ajv reads a default only from the immediate property schema. When there is
// no explicit one, put the default found inside allOf on a copy, so shared
// schemas stay untouched. A required parameter must still be sent, and path
// parameters are always required. Cookies are validated on a copy of
// req.cookies, so a default there would not reach the handler. deepObject has
// its own default logic.
function inferDefault(
  apiDocs: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1,
  parameter: OpenAPIV3.ParameterObject,
  schema: OpenAPIV3.SchemaObject,
  validation: object,
): object {
  if (
    validation['default'] !== undefined ||
    parameter.required ||
    !['query', 'header'].includes(parameter.in) ||
    parameter.style === 'deepObject'
  ) {
    return validation;
  }
  const inferred = parameterDefault(
    apiDocs,
    parameter,
    (parameter.schema ?? schema) as Schema,
  );
  return inferred === undefined
    ? validation
    : { ...validation, default: inferred };
}

// OpenAPI 3.0 Reference Objects ignore sibling fields. In 3.1 a schema
// can add constraints alongside $ref, but nullable is a 3.0-only keyword.
function parameterSchemas(
  ajv: Ajv,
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

  const coercion = narrowedAnyOf(schema, siblings);
  if (coercion) {
    return {
      validation: { ...coercion, default: defaultValue },
      constraints: { $ref, ...siblings },
    };
  }

  const types = siblingTypes(ajv, schema, siblings);
  // Unevaluated locations depend on annotations produced by the target.
  const evaluated =
    'unevaluatedProperties' in siblings || 'unevaluatedItems' in siblings;
  return {
    validation: types
      ? { default: defaultValue, allOf: [types, { $ref }] }
      : target,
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
    // Classified after Ajv has resolved the references of their schemas.
    const contents: { field: string; name: string }[] = [];

    parameters.forEach((p) => {
      const parameter = dereferenceParameter(this._apiDocs, p);

      this.validateParameterType(path, parameter);

      const reqField = PARAM_TYPE[parameter.in];
      const { name, schema: target } = normalizeParameter(this._ajv, parameter);
      const schema = parameter.schema?.['$ref']
        ? (decodingSchema(this._apiDocs, target) as OpenAPIV3.SchemaObject)
        : target;

      if (!schemas[reqField].properties) {
        resolvedParameterSchemas[reqField] = { properties: {} };
        schemas[reqField] = {
          type: 'object',
          properties: {},
        };
      }

      // Keep identified resources in their original location. Ajv reads
      // defaults from the immediate property, while mutation needs the target.
      const parsed = parameterSchemas(
        this._ajv,
        parameter,
        schema,
        this._apiDocs.openapi,
      );
      const properties = parsed.constraints?.['properties'];
      resolvedParameterSchemas[reqField].properties[name] = properties
        ? { ...schema, properties: { ...schema.properties, ...properties } }
        : schema;
      schemas[reqField].properties[name] = inferDefault(
        this._apiDocs,
        parameter,
        schema,
        parsed.validation,
      );
      if (parsed.constraints) {
        constraints[reqField] ??= { properties: {} };
        constraints[reqField].properties[name] = parsed.constraints;
      }
      if (parameter.content && reqField !== 'query') {
        contents.push({ field: reqField, name });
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
    return {
      parameters: schemas,
      resolvedParameterSchemas,
      constraints,
      contents,
    };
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
