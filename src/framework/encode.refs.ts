import type { ErrorObject } from 'ajv';

// The parser writes the references it creates as plain JSON pointers. When one
// points into a templated path (#/paths/~1items~1{id}/...), the braces make it
// an invalid URI reference. Percent-encode only the references that spec
// validation rejected: a $ref in a default, example or extension is plain data.
// Existing escapes are kept. Returns true if the document changed.
export function encodeInvalidRefs(doc: object, errors: ErrorObject[]): boolean {
  let changed = false;
  for (const { instancePath, params } of errors) {
    const tokens = instancePath
      .split('/')
      .slice(1)
      .map((token) => token.replace(/~1/g, '/').replace(/~0/g, '~'));
    if (params.format !== 'uri-reference' || tokens.pop() !== '$ref') continue;
    const node = tokens.reduce((value, token) => value[token], doc);
    const ref: string = node['$ref'];
    if (!ref.startsWith('#/')) continue;
    node['$ref'] = encodeURI(ref).replace(/%25/g, '%');
    changed ||= node['$ref'] !== ref;
  }
  return changed;
}
