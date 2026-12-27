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
      param.explode = true;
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
