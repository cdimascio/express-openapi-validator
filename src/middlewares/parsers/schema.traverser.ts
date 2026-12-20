import { OpenAPIV3 } from '../../framework/types';

type Schema = OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject;

// Only follow schema-valued keywords. Data under default, examples and
// extensions may have the same keys as a schema.
export function visitSchemaChildren(
  schema: Schema,
  is31: boolean,
  visit: (child: Schema, keyword: string, key?: string) => void,
) {
  const list = (keyword: string) => {
    schema[keyword]?.forEach((child, i) => visit(child, keyword, String(i)));
  };
  const map = (keyword: string) => {
    const children = schema[keyword];
    if (children) {
      for (const key of Object.keys(children))
        visit(children[key], keyword, key);
    }
  };
  const single = (keyword: string) => {
    const child = schema[keyword];
    // Boolean schemas have no annotations to preprocess.
    if (child && typeof child === 'object') visit(child, keyword);
  };

  list('allOf');
  list('oneOf');
  list('anyOf');
  single('items');
  map('properties');
  single('additionalProperties');
  // Leave predicates to Ajv. Attaching modifying SerDes keywords to
  // not, if, contains or propertyNames can change data while testing it.

  if (is31) {
    list('prefixItems');
    map('$defs');
    map('patternProperties');
    map('dependentSchemas');
    single('then');
    single('else');
    single('unevaluatedItems');
    single('unevaluatedProperties');
  }
}

// Lookup during preprocessing must not compile an unprocessed component.
// Ajv resolves anchors and scoped identifiers later, in the validation document.
export function pointerPath(ref: string): string[] | undefined {
  if (!ref.startsWith('#/')) return;
  return decodeURIComponent(ref.slice(2))
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));
}

export function atPath(doc: object, path: string[] | undefined) {
  let value = doc;
  if (!path) return;
  for (const part of path) {
    if (!value || !Object.prototype.hasOwnProperty.call(value, part)) return;
    value = value[part];
  }
  return value;
}
