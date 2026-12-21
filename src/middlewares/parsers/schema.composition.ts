import { Schema, SchemaIndex } from './schema.traverser';

type Flag = 'readOnly' | 'writeOnly';

// Collect annotations from schemas that always apply at this instance
// location. Crossing a property boundary starts a separate lookup.
export function projectRequired(index: SchemaIndex, flag: Flag) {
  const cache = new Map<Schema, Map<string, boolean>>();
  function marked(
    schema: Schema,
    name?: string,
    visited = new Set<Schema>(),
  ): boolean {
    if (!schema || visited.has(schema)) return false;
    const cached = cache.get(schema)?.get(name);
    if (cached !== undefined) return cached;
    const root = !visited.size;
    visited.add(schema);
    // A 3.0 Reference Object cannot contribute annotations of its own.
    if (schema.$ref && !index.is31)
      return marked(index.targets.get(schema), name, visited);
    const property = schema.properties?.[name];
    const found =
      (name === undefined
        ? schema[flag] === true
        : !!property && marked(property)) ||
      marked(index.targets.get(schema), name, visited) ||
      !!schema.allOf?.some((child) => marked(child, name, visited));
    // A negative result inside a cycle may depend on the entry point.
    if (found || root) {
      if (!cache.has(schema)) cache.set(schema, new Map());
      cache.get(schema).set(name, found);
    }
    return found;
  }

  // Do not replace an independently addressable schema. A pointer to
  // A/allOf/1 must keep its own required list even if A relaxes it.
  function project(
    owner: Schema,
    node: Schema,
    seen: Map<Schema, Schema>,
  ): Schema {
    if (!node) return node;
    if (seen.has(node)) return seen.get(node);
    if (
      node !== owner &&
      (index.alternatives.has(node) ||
        index.addressed.has(node) ||
        node.$id ||
        node.$anchor ||
        node.$dynamicAnchor)
    )
      return node;
    seen.set(node, node);
    let result = node;
    if (node.required?.length) {
      const required = node.required.filter((name) => !marked(owner, name));
      if (required.length !== node.required.length) {
        result = { ...node };
        if (required.length) result.required = required;
        else delete result.required;
      }
    }
    node.allOf?.forEach((branch, i) => {
      const child = project(owner, branch, seen);
      if (child === branch) return;
      if (result.allOf === node.allOf)
        result = { ...result, allOf: node.allOf.slice() };
      result.allOf[i] = child;
    });
    seen.set(node, result);
    return result;
  }

  for (const schema of index.nodes) {
    // A change to required can make a previously failing alternative start
    // coercing or deleting data. Preserve direct field handling there until
    // validation of alternatives can isolate those writes.
    if (index.unresolvedAlternative || index.alternatives.has(schema)) {
      if (
        index.transforms.has(schema) &&
        schema.properties &&
        !schema.allOf &&
        !schema.oneOf &&
        !schema.anyOf &&
        schema.required
      ) {
        const required = schema.required.filter(
          (name) => !schema.properties[name]?.[flag],
        );
        if (required.length) schema.required = required;
        else delete schema.required;
      }
      continue;
    }
    if (!index.owners.has(schema) || (!schema.allOf && !schema.required))
      continue;
    const result = project(schema, schema, new Map());
    if (result === schema) continue;
    if (result.allOf) schema.allOf = result.allOf;
    if (result.required) schema.required = result.required;
    else delete schema.required;
  }
}
