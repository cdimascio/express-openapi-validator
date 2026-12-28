// Measure warm validation of an optional JSON content header using compiled
// builds: node benchmark/content-parameters.js [baseline/dist] ./dist
const { performance } = require('node:perf_hooks');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const levels = 10;
const ref = (i) => ({ $ref: '#/components/schemas/Level' + i });
const schemas = { Level0: { type: 'object' } };
// Every level refers to the next one twice, so a naive walk visits 2^10 leaves.
for (let i = 1; i <= levels; i++)
  schemas['Level' + i] = { anyOf: [ref(i - 1), ref(i - 1)] };

const cases = [
  ['object, omitted', ref(0)],
  ['object, sent', ref(0), '{"id":1}'],
  ['shared anyOf, omitted', ref(levels)],
  ['shared anyOf, sent', ref(levels), '{"id":1}'],
];
const median = (a) => a.slice().sort((a, b) => a - b)[Math.floor(a.length / 2)];

function sample(dist) {
  const { RequestValidator } = require(
    path.resolve(dist, 'middlewares/openapi.request.validator'),
  );
  return cases.map(([, schema, value]) => {
    const content = { 'application/json': { schema } };
    const operation = {
      parameters: [{ name: 'x-filter', in: 'header', content }],
      responses: { 200: { description: 'OK' } },
    };
    const doc = {
      openapi: '3.1.0',
      info: { title: 'example', version: '1' },
      paths: { '/items': { get: operation } },
      components: { schemas: structuredClone(schemas) },
    };
    const validator = new RequestValidator(doc, { formats: {}, strict: false });
    const batch = (n) => {
      const start = performance.now();
      for (let i = 0; i < n; i++) {
        const req = {
          params: {},
          query: {},
          originalUrl: '/items',
          method: 'GET',
          headers: value ? { 'x-filter': value } : {},
          openapi: {
            schema: operation,
            expressRoute: '/items',
            pathParams: {},
          },
        };
        validator.validate(req, null, () => {});
      }
      return performance.now() - start;
    };
    try {
      batch(1);
    } catch (error) {
      if (error.status !== 400) throw error;
      return null;
    }
    // Warm up for 200 ms, then size each batch to take about 20 ms.
    let count = 0;
    for (const end = performance.now() + 200; performance.now() < end; )
      count += batch(10) && 10;
    const size = Math.ceil(count / 10);
    return median(Array.from({ length: 9 }, () => (batch(size) * 1000) / size));
  });
}

if (process.argv[2] === '--sample') {
  console.log(JSON.stringify(sample(process.argv[3])));
} else {
  const dirs = process.argv.slice(2);
  if (!dirs.length) dirs.push('./dist');
  const runs = dirs.map(() => []);
  // Five fresh processes per build, rotating the order.
  for (let round = 0; round < 5; round++) {
    for (let j = 0; j < dirs.length; j++) {
      const k = (round + j) % dirs.length;
      const args = [__filename, '--sample', dirs[k]];
      runs[k].push(
        JSON.parse(execFileSync(process.execPath, args, { encoding: 'utf8' })),
      );
    }
  }
  console.log(process.version, 'warm microseconds per request');
  console.table(
    cases.map(([scenario], i) => ({
      scenario,
      ...Object.fromEntries(
        dirs.map((dir, k) => {
          const times = runs[k].map((run) => run[i]);
          return [dir, times[0] ? +median(times).toFixed(2) : 'rejected'];
        }),
      ),
    })),
  );
}
