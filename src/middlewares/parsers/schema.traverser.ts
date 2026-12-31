import Ajv from 'ajv';
import { SchemaEnv } from 'ajv/dist/compile';
import { resolveUrl } from 'ajv/dist/compile/resolve';
import { OpenAPIV3 } from '../../framework/types';

// A Schema Object may combine a type, a reference and multiple applicators.
export type Schema = Omit<
  OpenAPIV3.CompositionSchemaObject,
  'type' | 'allOf' | 'oneOf' | 'anyOf' | 'properties'
> & {
  // OpenAPI 3.1 allows an array of types, e.g. ["array", "null"].
  type?: OpenAPIV3.SchemaObject['type'] | string[];
  $ref?: string;
  $id?: string;
  $anchor?: string;
  $dynamicAnchor?: string;
  $dynamicRef?: string;
  allOf?: Schema[];
  oneOf?: Schema[];
  anyOf?: Schema[];
  items?: Schema;
  properties?: Record<string, Schema>;
};

// Resolve document pointers without asking Ajv to compile the target.
// Leave non-pointer URIs and anchors to the validator.
export function localTarget<T = Schema>(
  root: object,
  ref: string,
  withinResource = false,
): T | undefined {
  if (!ref.startsWith('#/')) return;
  let path: string;
  try {
    path = decodeURIComponent(ref.slice(2));
  } catch {
    return;
  }
  let node = root;
  for (const token of path.split('/')) {
    // A pointer into another identified resource may need a different base.
    if (withinResource && node !== root && typeof node?.['$id'] === 'string')
      return;
    const part = token.replace(/~1/g, '/').replace(/~0/g, '~');
    if (!node || !Object.prototype.hasOwnProperty.call(node, part)) return;
    node = node[part];
  }
  return node as T;
}

// Reference siblings in 3.1 can change the wire shape. Only follow pointers
// with annotations or resource declarations; leave other combinations to Ajv.
const referenceMetadata = new Set([
  '$ref',
  '$id',
  '$defs',
  '$anchor',
  '$dynamicAnchor',
  '$comment',
  'title',
  'description',
  'default',
  'example',
  'examples',
  'deprecated',
  'externalDocs',
  'xml',
  'readOnly',
  'writeOnly',
]);

// Resolve only pointers whose resource is known, without compiling schemas.
// Return the resource as well: properties and allOf members inherit its scope.
export function scopedLocalSchema(
  resource: object,
  schema: Schema,
  is31: boolean,
): { schema: Schema; resource: object } | undefined {
  let seen: Set<Schema>;
  while (schema && typeof schema === 'object') {
    if (is31 && schema.$id !== undefined) {
      if (typeof schema.$id !== 'string' || !schema.$id) return;
      resource = schema;
    }
    if (is31 && schema['$dynamicRef'] !== undefined) return;
    if (schema.$ref === undefined) return { schema, resource };
    if (typeof schema.$ref !== 'string') return;
    // Ajv splits before decoding, so an encoded slash can change the target.
    if (/%2f/i.test(schema.$ref)) return;
    if (
      is31 &&
      Object.keys(schema).some((key) => !referenceMetadata.has(key))
    ) {
      return;
    }
    seen ??= new Set<Schema>();
    if (seen.has(schema)) return;
    seen.add(schema);
    schema = localTarget(resource, schema.$ref, is31);
  }
}

// OpenAPI 3.1 expresses multiple types as an array, so "array" can be one
// of the allowed types rather than the whole type value.
function isArrayType(type: Schema['type']): boolean {
  return type === 'array' || (Array.isArray(type) && type.includes('array'));
}

// The original walker selected one child keyword. Keep that selection only
// for existing transformations. Discovering more schemas must not activate
// a serializer/deserializer in a branch Ajv may later reject.
function transformationPath(schema: Schema) {
  if (schema.$ref) return '$ref';
  if (schema.allOf) return 'allOf';
  if (schema.oneOf) return 'oneOf';
  if (schema.anyOf) return 'anyOf';
  if (isArrayType(schema.type) && schema.items) return 'items';
  if (schema.properties) return 'properties';
  return 'additionalProperties';
}

const lists = ['allOf', 'oneOf', 'anyOf'];
const maps = ['properties'];
const singles = ['items', 'additionalProperties'];
const lists31 = [...lists, 'prefixItems'];
const maps31 = [...maps, '$defs', 'patternProperties', 'dependentSchemas'];
const singles31 = [
  ...singles,
  'then',
  'else',
  'unevaluatedItems',
  'unevaluatedProperties',
];

// Build a document-local index once. Do not traverse examples, defaults or
// extensions. Index predicates only to protect their dependencies.
export class SchemaIndex {
  // Inline allOf members share their enclosing projection. Only start
  // another pass at a new use site or an independently addressable target.
  readonly owners = new Set<Schema>();
  unresolvedAlternative = false;
  readonly nodes = new Set<Schema>();
  readonly targets = new Map<Schema, Schema>();
  readonly addressed = new Set<Schema>();
  readonly alternatives = new Set<Schema>();
  readonly transforms = new Set<Schema>();

  constructor(
    private readonly doc: object,
    readonly is31: boolean,
  ) {}

  // Parameter references, arrays and content have separate decoding paths.
  // Account for their dependencies without enabling new transformations.
  private readonly inspected = new Set<object>();
  protect(parameter: OpenAPIV3.ParameterObject | OpenAPIV3.ReferenceObject) {
    if (!parameter || this.inspected.has(parameter)) return;
    this.inspected.add(parameter);
    if ('$ref' in parameter) {
      this.protect(
        localTarget<OpenAPIV3.ParameterObject>(this.doc, parameter.$ref),
      );
      return;
    }
    this.add(parameter.schema, this.doc, false, true);
    for (const media of Object.values(parameter.content ?? {}))
      this.add(media.schema, this.doc, false, true);
  }

  add(
    schema: Schema,
    resource = this.doc,
    transform = true,
    alternative = false,
    inline = false,
  ) {
    if (!schema || typeof schema !== 'object') return;
    if (!inline || schema.$id || schema.$anchor || schema.$dynamicAnchor)
      this.owners.add(schema);
    if (
      this.nodes.has(schema) &&
      (!transform || this.transforms.has(schema)) &&
      (!alternative || this.alternatives.has(schema))
    )
      return;
    this.nodes.add(schema);
    if (transform) this.transforms.add(schema);
    if (alternative) this.alternatives.add(schema);
    if (this.is31 && schema.$id) resource = schema;
    if (schema['not']) this.add(schema['not'], resource, false, true);
    if (this.is31) {
      for (const key of ['if', 'contains', 'propertyNames']) {
        if (schema[key]) this.add(schema[key], resource, false, true);
      }
    }
    if (alternative && this.is31 && schema['$dynamicRef'])
      this.unresolvedAlternative = true;
    const path = transform && transformationPath(schema);

    if (schema.$ref) {
      const target = localTarget(resource, schema.$ref);
      if (target && typeof target === 'object') {
        this.targets.set(schema, target);
        this.addressed.add(target);
        this.add(target, resource, transform, alternative);
      } else if (alternative && target === undefined) {
        // An anchor or URI may name any resource in the document. Only
        // Ajv can resolve it, so retain legacy projections in this case.
        this.unresolvedAlternative = true;
      }
      if (!this.is31) return;
    }
    for (const key of this.is31 ? lists31 : lists) {
      const children = schema[key];
      if (!children) continue;
      const conditional = alternative || key === 'oneOf' || key === 'anyOf';
      for (const child of children)
        this.add(child, resource, key === path, conditional, key === 'allOf');
    }
    for (const key of this.is31 ? maps31 : maps) {
      const children = schema[key];
      if (!children) continue;
      for (const name of Object.keys(children))
        this.add(children[name], resource, key === path, alternative);
    }
    for (const key of this.is31 ? singles31 : singles) {
      if (schema[key])
        this.add(schema[key], resource, key === path, alternative);
    }
  }
}

// Ajv deserializes a value before it checks these keywords of the enclosing
// array, or the next member or alternative. They must see the original strings.
const checkedAfterDeserialization = [
  'uniqueItems',
  'contains',
  'allOf',
  'oneOf',
  'anyOf',
  'not',
  'if',
];

// Inspect the schema while compiling an operation, never per request.
export function needsOriginalValues(
  doc: object,
  is31: boolean,
  schema: Schema,
): boolean {
  const index = new SchemaIndex(doc, is31);
  index.add(schema, doc, false, true);
  // Only Ajv can resolve the remaining references, so assume the worst.
  if (index.unresolvedAlternative) return true;
  const nodes = [...index.nodes];
  return (
    nodes.some((node) => node['x-eov-req-serdes']) &&
    nodes.some((node) => checkedAfterDeserialization.some((key) => node[key]))
  );
}

// For decoding only. Validation must use the original reference and its
// siblings. Resolve once while compiling an operation, never per request.
export function decodingSchema(doc: object, schema: Schema): Schema {
  if (!schema?.$ref) return schema;
  const seen = new Set<Schema>();
  let result = schema;
  let node = schema;
  while (node?.$ref && !node.$id && !seen.has(node)) {
    seen.add(node);
    node = localTarget(doc, node.$ref);
    if (!node) break;
    const { $ref, ...siblings } = result;
    // Use the referenced wire shape for decoding. A format on an outer
    // wrapper must not turn an object into an unchecked binary upload.
    result = { ...siblings, ...node, format: node.format };
    if (siblings.properties && node.properties)
      result.properties = { ...siblings.properties, ...node.properties };
  }
  return result;
}

const containerTypes = ['object', 'array', 'null'];

// Whether only an object or array (or null) can match, so that a raw string
// never does. Resolve once while compiling an operation, never per request.
// root is the compiled validator that holds the schema. Look up the references
// Ajv resolved there, so that both agree on the target within an $id resource.
export function requiresContainer(
  ajv: Ajv,
  root: SchemaEnv,
  schema: Schema,
  is31: boolean,
): boolean {
  const { uriResolver } = ajv.opts;
  // Shared schemas are visited once for each base URI, since it decides what
  // their references mean. undefined marks a schema in progress.
  const results = new Map<string, Map<Schema, boolean | undefined>>();
  let unsafe = false;
  const required = (node: Schema, baseId: string, root: SchemaEnv): boolean => {
    if (!node) return false;
    // A same-instance dynamic reference can resolve to a cycle at runtime.
    // Do not guess its target or change the parameter's legacy decoding.
    // References in properties/items are not visited by this classification.
    if (is31 && node.$dynamicRef !== undefined) {
      unsafe = true;
      return false;
    }
    if (!results.has(baseId)) results.set(baseId, new Map());
    const visited = results.get(baseId);
    if (visited.has(node)) {
      unsafe ||= visited.get(node) === undefined;
      return !!visited.get(node);
    }
    visited.set(node, undefined);
    const target = !!node.$ref && referenced(node.$ref, baseId, root);
    // A 3.0 Reference Object ignores its siblings.
    let result = target;
    if (!node.$ref || is31) {
      const member = (child: Schema) => nested(child, baseId, root);
      // Visit every member, without short-circuiting, to find each cycle.
      const allOf = (node.allOf ?? []).map(member);
      const oneOf = node.oneOf?.map(member);
      const anyOf = node.anyOf?.map(member);
      result ||=
        (!!node.type &&
          [].concat(node.type).every((t) => containerTypes.includes(t))) ||
        allOf.some(Boolean) ||
        !!oneOf?.every(Boolean) ||
        !!anyOf?.every(Boolean);
    }
    visited.set(node, result);
    return result;
  };
  const nested = (node: Schema, baseId: string, root: SchemaEnv) =>
    required(
      node,
      node?.$id ? resolveUrl(uriResolver, baseId, node.$id) : baseId,
      root,
    );
  const referenced = (ref: string, baseId: string, root: SchemaEnv) => {
    const target = root.refs[resolveUrl(uriResolver, baseId, ref)];
    return target instanceof SchemaEnv
      ? required(target.schema as Schema, target.baseId, target.root)
      : // Ajv only inlines a target that has no references of its own.
        required(target as Schema, baseId, root);
  };
  // Leave same-instance cycles and dynamic references unparsed rather than
  // enabling validation recursion that the legacy decoding did not trigger.
  return nested(schema, root.baseId, root) && !unsafe;
}
