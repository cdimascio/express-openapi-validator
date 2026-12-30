// Run from the project root with node benchmark/query-arrays.js ./dist [other dist directories]
// Times request parameter mutation for several explode: false array parameters.
const { performance } = require('node:perf_hooks');
const path = require('node:path');
const querystring = require('node:querystring');

const dirs = process.argv.slice(2);
if (!dirs.length) throw new Error('Pass at least one compiled dist directory');

function createMutator(dir, count) {
  const { RequestParameterMutator } = require(
    path.resolve(dir, 'middlewares/parsers/req.parameter.mutator'),
  );
  const properties = {};
  const parameters = Array.from({ length: count }, (_, i) => {
    const schema = { type: 'array', items: { type: 'string' } };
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

function measure(dir, count, value, iterations = 10000) {
  const { mutator, parameters } = createMutator(dir, count);
  const query = parameters.map((p) => `${p.name}=${value}`).join('&');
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
  for (const value of ['a,b,c', 'a%2Cb,c']) {
    const row = { parameters: count, value };
    for (const dir of dirs) row[dir] = measure(dir, count, value);
    console.log(row);
  }
}
