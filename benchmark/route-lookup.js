// Run from the project root with node -r ts-node/register/transpile-only benchmark/route-lookup.js
const { performance } = require('node:perf_hooks');
const { OpenApiContext } = require('../src/framework/openapi.context');
const { applyOpenApiMetadata } = require('../src/middlewares/openapi.metadata');

function createMiddleware(size) {
  const paths = {};
  const routes = Array.from({ length: size }, (_, i) => {
    const openApiRoute = `/items${i}/{id}`;
    paths[openApiRoute] = { get: {} };
    return {
      basePath: '',
      expressRoute: `/items${i}/:id`,
      openApiRoute,
      method: 'GET',
    };
  });
  const spec = { apiDoc: { paths }, routes, basePaths: ['/'], serial: 1 };
  return applyOpenApiMetadata(new OpenApiContext(spec, null, true), null);
}

function measure(middleware, path, iterations) {
  const req = {
    app: { enabled: () => false },
    baseUrl: '',
    method: 'GET',
    originalUrl: path,
    path,
  };
  const next = () => {};
  const run = () => {
    const start = performance.now();
    for (let i = 0; i < iterations; i++) middleware(req, null, next);
    return ((performance.now() - start) * 1000) / iterations;
  };
  run();
  const samples = Array.from({ length: 9 }, run);
  return samples.sort((a, b) => a - b)[4].toFixed(2);
}

console.log(
  'Median microseconds per warm metadata lookup (undocumented routes ignored)',
);
for (const size of [10, 100, 1000]) {
  const middleware = createMiddleware(size);
  const iterations = 100000 / size;
  console.log({
    routes: size,
    first: measure(middleware, '/items0/123', iterations),
    last: measure(middleware, `/items${size - 1}/123`, iterations),
    miss: measure(middleware, '/missing', iterations),
  });
}
