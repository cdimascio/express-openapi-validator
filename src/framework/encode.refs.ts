// The parser writes the references it creates as plain JSON pointers. When one
// points into a templated path (#/paths/~1items~1{id}/...), the braces make it
// an invalid URI reference, so percent-encode it. Existing escapes are kept.
export function encodeLocalRefs<T>(doc: T): T {
  const seen = new Set<object>();
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    const ref = node['$ref'];
    if (typeof ref === 'string' && ref.startsWith('#/')) {
      node['$ref'] = encodeURI(ref).replace(/%25/g, '%');
    }
    Object.values(node).forEach(visit);
  };
  visit(doc);
  return doc;
}
