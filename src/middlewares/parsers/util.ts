import Ajv from 'ajv';
import { isDeepStrictEqual } from 'util';
import { OpenAPIV3 } from '../../framework/types';

/**
 * Returns the one default that a schema's `allOf` members agree on, or
 * undefined. Ajv applies only a `default` written on the parameter schema
 * itself, so a default inside `allOf` is otherwise lost (#1065). A schema
 * with its own `default` wins over its members. When members disagree, or a
 * `$ref` cannot be resolved, no default is inferred, and an explicit
 * `default` on the parameter schema resolves it.
 */
export function allOfDefault(
  schema: object,
  resolveRef: (ref: string) => unknown,
): unknown {
  const defaults: unknown[] = [];
  let unresolved = false;
  const visitedRefs = new Set<string>();
  const visitedSchemas = new Set<object>();

  const visit = (node: unknown): void => {
    if (node === null || typeof node !== 'object') {
      return;
    }
    if (visitedSchemas.has(node)) {
      return;
    }
    visitedSchemas.add(node);

    const current = node as Record<string, unknown>;
    if (current.default !== undefined) {
      defaults.push(current.default);
      return;
    }

    // In OpenAPI 3.1 a `$ref` can sit next to `allOf`, so a repeated `$ref`
    // skips only the reference, not the siblings.
    if (typeof current.$ref === 'string' && !visitedRefs.has(current.$ref)) {
      visitedRefs.add(current.$ref);
      const target = resolveRef(current.$ref);
      if (target === undefined) {
        unresolved = true;
        return;
      }
      visit(target);
    }

    if (Array.isArray(current.allOf)) {
      current.allOf.forEach(visit);
    }
  };

  visit(schema);

  if (unresolved || defaults.length === 0) {
    return undefined;
  }
  const first = defaults[0];
  return defaults.every((value) => isDeepStrictEqual(value, first))
    ? first
    : undefined;
}

/**
 * Resolves a local `$ref` such as `#/components/parameters/P/schema` against
 * the document, or returns undefined. Ajv registers only `components.schemas`
 * under their own keys, and `getSchema` compiles the schema it returns, which
 * throws for a `$ref` outside `components.schemas`.
 */
export function resolveLocalRef(doc: object, ref: string): unknown {
  if (!ref.startsWith('#/')) return undefined;
  let node: unknown = doc;
  for (const token of ref.slice(2).split('/')) {
    let key: string;
    try {
      key = decodeURIComponent(token).replace(/~1/g, '/').replace(/~0/g, '~');
    } catch {
      return undefined;
    }
    if (
      node === null ||
      typeof node !== 'object' ||
      !Object.prototype.hasOwnProperty.call(node, key)
    ) {
      return undefined;
    }
    node = (node as Record<string, unknown>)[key];
  }
  return node;
}

export function dereferenceParameter(
  apiDocs: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1,
  parameter: OpenAPIV3.ReferenceObject | OpenAPIV3.ParameterObject,
): OpenAPIV3.ParameterObject {
  // TODO this should recurse or use ajv.getSchema - if implemented as such, may want to cache the result
  // as it is called by query.paraer and req.parameter mutator
  if (is$Ref(parameter)) {
    const p = <OpenAPIV3.ReferenceObject>parameter;
    const id = p.$ref.replace(/^.+\//i, '');
    return <OpenAPIV3.ParameterObject>apiDocs.components.parameters[id];
  } else {
    return <OpenAPIV3.ParameterObject>parameter;
  }
}

export function normalizeParameter(
  ajv: Ajv,
  parameter: OpenAPIV3.ParameterObject,
): {
  name: string;
  schema: OpenAPIV3.SchemaObject;
} {
  let schema;
  if (is$Ref(parameter)) {
    schema = dereferenceSchema(ajv, parameter['$ref']);
  } else if (parameter?.schema?.['$ref']) {
    schema = dereferenceSchema(ajv, parameter.schema['$ref']);
  } else {
    schema = parameter.schema;
  }
  if (!schema && parameter.content) {
    const contentType = Object.keys(parameter.content)[0];
    schema = parameter.content?.[contentType]?.schema;
  }
  if (!schema) {
    schema = parameter;
  }

  applyParameterStyle(parameter);
  applyParameterExplode(parameter);

  const name =
    parameter.in === 'header' ? parameter.name.toLowerCase() : parameter.name;

  return { name, schema };
}

function applyParameterStyle(param: OpenAPIV3.ParameterObject) {
  if (!param.style) {
    if (param.in === 'path') {
      param.style = 'simple';
    } else if (param.in === 'query') {
      param.style = 'form';
    } else if (param.style === 'header') {
      param.style = 'simple';
    } else if (param.style === 'cookie') {
      param.style = 'form';
    }
  }
}

function applyParameterExplode(param: OpenAPIV3.ParameterObject) {
  if (param.explode == null) {
    if (param.in === 'path') {
      param.explode = false;
    } else if (param.in === 'query') {
      param.explode = true;
    } else if (param.style === 'header') {
      param.explode = false;
    } else if (param.style === 'cookie') {
      param.explode = true;
    }
  }
}

export function dereferenceSchema(ajv: Ajv, ref: string) {
  // TODO cache schemas - so that we don't recurse every time
  const derefSchema = ajv.getSchema(ref);
  if (derefSchema?.['$ref']) {
    return dereferenceSchema(ajv, '');
  }
  return derefSchema?.schema;
}

function is$Ref(
  parameter: OpenAPIV3.ParameterObject | OpenAPIV3.ReferenceObject,
): boolean {
  return parameter.hasOwnProperty('$ref');
}
