import Ajv from 'ajv';
import { isDeepStrictEqual } from 'util';
import { OpenAPIV3 } from '../../framework/types';
import { localTarget, Schema } from './schema.traverser';

/**
 * Returns the one default that a schema's `allOf` members and references
 * agree on, or undefined. Ajv applies only a `default` written on the
 * property schema itself, so a default inside `allOf` is otherwise lost
 * (#1065). A schema with its own `default` wins over its members. When
 * members disagree, or a `$ref` cannot be resolved, no default is inferred.
 */
export function allOfDefault(
  doc: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1,
  schema: Schema,
): unknown {
  const ignoreRefSiblings = doc.openapi.startsWith('3.0.');
  const defaults: unknown[] = [];
  const seen = new Set<Schema>();
  let unresolved = false;

  const visit = (node: Schema, resource: object): void => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    // In OpenAPI 3.1 an `$id` starts a resource with its own local pointers.
    if (!ignoreRefSiblings && node.$id) resource = node;

    const followRef = () => {
      const target = localTarget(resource, node.$ref);
      if (target === undefined) unresolved = true;
      else visit(target, resource);
    };
    // An OpenAPI 3.0 Reference Object ignores every keyword next to `$ref`.
    if (node.$ref && ignoreRefSiblings) return followRef();
    if (node.default !== undefined) {
      defaults.push(node.default);
      return;
    }
    if (node.$ref) followRef();
    node.allOf?.forEach((member) => visit(member, resource));
  };
  visit(schema, doc);

  const [first, ...rest] = defaults;
  return !unresolved && rest.every((value) => isDeepStrictEqual(value, first))
    ? first
    : undefined;
}

// Dereferencing merges the keywords next to a `$ref` into its target, so the
// default of a parameter is decided on a bundled copy of the document and
// recorded here while the spec loads.
const recordedDefaults = new WeakMap<object, unknown>();

// Follow a bundled Reference Object, keeping its siblings like dereferencing.
function bundledNode(root: object, node: any): any {
  const seen = new Set<object>();
  while (typeof node?.$ref === 'string' && !seen.has(node)) {
    seen.add(node);
    const { $ref, ...siblings } = node;
    const target = localTarget<object>(root, $ref);
    node = Object.keys(siblings).length ? { ...target, ...siblings } : target;
  }
  return node;
}

/**
 * Records the `allOf` default of every parameter in a dereferenced document,
 * read from a bundled copy of the same document. A parameter the copy cannot
 * answer for, or every parameter when there is no copy, gets no default.
 */
export function recordParameterDefaults(
  doc: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1,
  bundled?: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1,
): void {
  const key = (p: OpenAPIV3.ParameterObject) => `${p.in}:${p.name}`;
  const record = (parameters: any, source: any) => {
    const sources = new Map<string, OpenAPIV3.ParameterObject>();
    for (const item of bundledNode(bundled, source) ?? []) {
      const p = bundledNode(bundled, item);
      sources.set(key(p), p);
    }
    for (const parameter of parameters ?? []) {
      const p = sources.get(key(parameter));
      const content = Object.values(p?.content ?? {})[0];
      const schema = p?.schema ?? content?.schema;
      recordedDefaults.set(
        parameter,
        schema && allOfDefault(bundled, schema as Schema),
      );
    }
  };

  for (const [path, pathItem] of Object.entries(doc.paths ?? {})) {
    const source = bundledNode(bundled, bundled?.paths?.[path]);
    for (const [field, value] of Object.entries(pathItem ?? {})) {
      if (field === 'parameters') record(value, source?.parameters);
      else
        record(
          (value as OpenAPIV3.OperationObject)?.parameters,
          bundledNode(bundled, source?.[field])?.parameters,
        );
    }
  }
}

export function parameterDefault(
  apiDocs: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1,
  parameter: OpenAPIV3.ParameterObject,
  schema: Schema,
): unknown {
  return recordedDefaults.has(parameter)
    ? recordedDefaults.get(parameter)
    : allOfDefault(apiDocs, schema);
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
    } else if (param.in === 'header') {
      param.style = 'simple';
    } else if (param.in === 'cookie') {
      param.style = 'form';
    }
  }
}

function applyParameterExplode(param: OpenAPIV3.ParameterObject) {
  if (param.explode == null) {
    if (param.in === 'path') {
      param.explode = false;
    } else if (param.in === 'query') {
      // These styles join an array into one value unless explode is set.
      param.explode =
        param.style !== 'spaceDelimited' && param.style !== 'pipeDelimited';
    } else if (param.in === 'header') {
      param.explode = false;
    }
    // Leave cookies unset. A cookie name can be sent only once, so an array
    // can only arrive as one comma separated value (ids=1,2,3).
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
