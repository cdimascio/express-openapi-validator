import { OpenAPIV3 } from '../../framework/types';
import { atPath, pointerPath } from './schema.traverser';

type Schema = OpenAPIV3.CompositionSchemaObject & { $ref?: string };
type Flag = 'readOnly' | 'writeOnly';

// Only allOf and references contribute unconditional annotations at the
// same instance location. A property or union branch starts a new context.
function walkIntersection(
  schema: Schema,
  doc: object,
  is31: boolean,
  visit: (node: Schema, resource: object) => void,
  seen = new Set<Schema>(),
) {
  if (!schema || typeof schema !== 'object' || seen.has(schema)) return;
  seen.add(schema);
  if (is31 && schema['$id']) doc = schema;
  if (schema.$ref) {
    const target = atPath(doc, pointerPath(schema.$ref));
    walkIntersection(target, doc, is31, visit, seen);
    if (!is31) return;
  }
  visit(schema, doc);
  for (const branch of schema.allOf ?? []) {
    walkIntersection(branch as Schema, doc, is31, visit, seen);
  }
}

function hasFlag(property: Schema, doc: object, is31: boolean, flag: Flag) {
  if (!property) return false;
  if (!property.$ref && !property.allOf) return property[flag] === true;
  let found = false;
  walkIntersection(property, doc, is31, (node) => {
    if (node[flag] === true) found = true;
  });
  return found;
}

// Copy changed inline paths only. Other consumers of a shared component
// must retain their own required lists. Never write through a reference.
function project(
  schema: Schema,
  names: Set<string>,
  projected: Map<Schema, Schema>,
): Schema {
  if (!schema) return schema;
  if (projected.has(schema)) return projected.get(schema);
  projected.set(schema, schema);
  let result = schema;
  if (schema.required?.some((name) => names.has(name))) {
    result = {
      ...schema,
      required: schema.required.filter((name) => !names.has(name)),
    };
    if (!result.required.length) delete result.required;
  }
  if (schema.allOf) {
    schema.allOf.forEach((branch, i) => {
      const child = project(branch as Schema, names, projected);
      if (child === branch) return;
      if (result.allOf === schema.allOf) {
        result = { ...result, allOf: schema.allOf.slice() };
      }
      result.allOf[i] = child;
    });
  }
  projected.set(schema, result);
  return result;
}

export function projectRequired(
  schema: Schema,
  doc: object,
  is31: boolean,
  flag: Flag,
) {
  if (!schema.allOf && !schema.$ref) {
    // Inspect the owner, since the same property can occur under many parents.
    const props = schema.properties;
    if (
      props &&
      schema.required?.some((name) =>
        hasFlag(props[name] as Schema, doc, is31, flag),
      )
    ) {
      schema.required = schema.required.filter(
        (name) => !hasFlag(props[name] as Schema, doc, is31, flag),
      );
      if (!schema.required.length) delete schema.required;
    }
    return;
  }
  const names = new Set<string>();
  walkIntersection(schema, doc, is31, (node, resource) => {
    for (const name of Object.keys(node.properties ?? {})) {
      if (hasFlag(node.properties[name] as Schema, resource, is31, flag))
        names.add(name);
    }
  });
  if (!names.size) return;
  const result = project(schema, names, new Map());
  if (result === schema) return;
  if (result.allOf) schema.allOf = result.allOf;
  if (result.required) schema.required = result.required;
  else delete schema.required;
}
