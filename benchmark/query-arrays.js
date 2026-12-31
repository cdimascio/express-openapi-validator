// Run from the project root with node benchmark/query-arrays.js ./dist [other dist directories]
// Times request parameter mutation for non-exploded arrays and scalar controls.
const { performance } = require('node:perf_hooks');
const path = require('node:path');
const querystring = require('node:querystring');

const dirs = process.argv.slice(2);
if (!dirs.length) throw new Error('Pass at least one compiled dist directory');

function createMutator(dir, count, type) {
  const { RequestParameterMutator } = require(
    path.resolve(dir, 'middlewares/parsers/req.parameter.mutator'),
  );
  const properties = {};
  const parameters = Array.from({ length: count }, (_, i) => {
    const schema = type === 'array' ? { type, items: { type: 'string' } } : { type };
    properties[`p${i}`] = schema;
    return {
      name: `p${i}`,
      in: 'query',
      style: 'form',
      explode: false,
      schema,
    };
  });
  const apiDoc = { openapi: '3.0.3', paths: {} };
  const parsedSchema = { query: { type: 'object', properties } };
  const mutator = new RequestParameterMutator(null, apiDoc, '/', parsedSchema);
  return { mutator, parameters };
}

function measure(dir, count, type, value, iterations = 10000) {
  const { mutator, parameters } = createMutator(dir, count, type);
  const query = parameters
    .map((p, i) => `${p.name}=${type === 'string' && i > 0 ? 'abc' : value}`)
    .join('&');
  const decoded = querystring.parse(query);
  const run = () => {
    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
      mutator.modifyRequest({
        originalUrl: `/items?${query}`,
        query: { ...decoded },
        openapi: { schema: { parameters } },
      });
    }
    return ((performance.now() - start) * 1000) / iterations;
  };
  for (let i = 0; i < 4; i++) run();
  const samples = Array.from({ length: 9 }, run);
  return samples.sort((a, b) => a - b)[4].toFixed(2);
}

console.log('Median microseconds per request');
for (const count of [1, 10, 25]) {
  for (const [type, value] of [
    ['array', 'a,b,c'],
    ['array', 'a%2Cb,c'],
    ['string', 'abc'],
    ['string', 'a%2Cb'],
  ]) {
    const row = { parameters: count, type, value };
    for (const dir of dirs) row[dir] = measure(dir, count, type, value);
    console.log(row);
  }
}
