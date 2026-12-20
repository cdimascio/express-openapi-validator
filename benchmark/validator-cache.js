// Compile each checkout first. From the PR checkout, run
// node benchmark/validator-cache.js /path/to/baseline/dist ./dist
// Each sample runs in a fresh process to isolate the two validator sets.
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const assert = require('node:assert/strict');

function measure(dist) {
  const { RequestValidator } = require(
    path.join(dist, 'middlewares/openapi.request.validator'),
  );
  const { ResponseValidator } = require(
    path.join(dist, 'middlewares/openapi.response.validator'),
  );
  const content = { 'application/json': { schema: { type: 'object' } } };
  const schema = {
    requestBody: { content },
    responses: { 200: { description: 'OK', content } },
  };
  const doc = {
    openapi: '3.1.0',
    info: { title: 'Items', version: '1' },
    paths: { '/items': { post: schema } },
  };
  const options = { formats: {}, strict: false };
  const requests = new RequestValidator(doc, options);
  const responses = new ResponseValidator(doc, options);
  function visit(i) {
    const req = {
      params: {},
      query: {},
      body: {},
      originalUrl: '/items',
      method: 'POST',
      headers: { 'content-type': 'application/json; profile=p' + i },
      openapi: { schema, expressRoute: '/items', pathParams: {} },
    };
    let accepted = false;
    requests.validate(req, null, () => {
      accepted = true;
    });
    assert.ok(accepted);
    const validators = responses._getOrBuildValidator(req, schema.responses);
    responses._validate({
      validators,
      body: {},
      statusCode: 200,
      path: '/items',
      accepts: ['application/json'],
    });
  }

  // Warm the code paths with just ten distinct headers.
  for (let i = 0; i < 10000; i++) visit(i % 10);
  global.gc();
  global.gc();
  const start = process.memoryUsage().heapUsed;
  for (let i = 10; i < 250; i++) visit(i);
  global.gc();
  global.gc();
  const delta = process.memoryUsage().heapUsed - start;
  // Keep both caches live across the final collection.
  const size = (cache) =>
    cache instanceof Map ? cache.size : Object.keys(cache).length;
  return {
    requestEntries: size(requests.middlewareCache),
    responseEntries: size(responses.validatorsCache),
    delta,
  };
}

if (process.argv[2] === '--sample') {
  console.log(JSON.stringify(measure(process.argv[3])));
} else {
  const dirs = process.argv.slice(2);
  if (!dirs.length) dirs.push('./dist');
  for (const dir of dirs) {
    const samples = Array.from({ length: 5 }, () =>
      JSON.parse(
        execFileSync(
          process.execPath,
          ['--expose-gc', __filename, '--sample', path.resolve(dir)],
          { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
        ),
      ),
    );
    const median = samples.sort((a, b) => a.delta - b.delta)[2];
    console.log(dir, {
      requestEntries: median.requestEntries,
      responseEntries: median.responseEntries,
      medianHeapDeltaMiB: (median.delta / 2 ** 20).toFixed(2),
      heapDeltasBytes: samples.map((s) => s.delta),
    });
  }
}
