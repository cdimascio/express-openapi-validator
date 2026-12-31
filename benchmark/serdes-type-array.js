// Run against each compiled checkout in a separate process:
// node benchmark/serdes-type-array.js [path/to/dist]
const { resolve } = require('node:path');
const { performance } = require('node:perf_hooks');
const dist = resolve(process.argv[2] || 'dist');
const { SchemaPreprocessor } = require(
  dist + '/middlewares/parsers/schema.preprocessor',
);
const { createValidationAjv } = require(dist + '/framework/ajv');
const { dateTime } = require(dist + '/framework/base.serdes');
const options = {
  strict: false,
  formats: {},
  serDesMap: { 'date-time': dateTime.serializer },
};
const iso = '2026-04-06T23:07:24.515Z';

function median(run) {
  const samples = [];
  for (let i = 0; i < 41; i++) {
    const elapsed = run();
    if (i >= 10) samples.push(elapsed);
  }
  return samples.sort((a, b) => a - b)[15].toFixed(3);
}

function prepare(schema) {
  const doc = {
    openapi: '3.1.0',
    paths: {},
    components: { schemas: { Value: schema } },
  };
  return new SchemaPreprocessor(doc, options, {}).preProcess().apiDocRes;
}

const date = { type: ['string', 'null'], format: 'date-time' };
const plain = { type: 'string' };
const template = JSON.stringify({
  type: 'object',
  properties: Object.fromEntries(
    Array.from({ length: 1000 }, (_, i) => ['p' + i, i % 10 ? plain : date]),
  ),
});
console.log(
  'preprocess 1,000 properties (ms)',
  median(() => {
    const schema = JSON.parse(template);
    const start = performance.now();
    prepare(schema);
    return performance.now() - start;
  }),
);

for (const [name, field] of Object.entries({ plain, date })) {
  const doc = prepare({
    type: ['array', 'null'],
    items: { type: 'object', properties: { createdAt: field } },
  });
  const ajv = createValidationAjv(doc, options, 'response');
  const validate = ajv.compile({
    type: 'object',
    properties: { response: doc.components.schemas.Value },
  });
  // Reuse valid wire strings so both versions perform equivalent work.
  const data = {
    response: Array.from({ length: 100 }, () => ({ createdAt: iso })),
  };
  console.log(
    name,
    '100,000 values (ms)',
    median(() => {
      const start = performance.now();
      for (let i = 0; i < 1000; i++) {
        if (!validate(data)) throw Error(ajv.errorsText(validate.errors));
      }
      return performance.now() - start;
    }),
  );
}
