// Measure request validation or isolate media selection using compiled builds.
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { loadParser } = require('./media-parser');

const json = 'application/json';
const charset = json + '; charset=utf-8';
const profiles = (n) =>
  Array.from({ length: n }, (_, i) => json + '; profile=p' + i);
const cases = [
  ['exact', [json]],
  ['charset', [charset]],
  ['compact', [json + ';charset=UTF-8']],
  ['profile', profiles(1)],
  ['alternate', [json, charset]],
  ['cycle4', profiles(4)],
  ['cycle8', profiles(8)],
  ['cycle250', profiles(250)],
  ['wildcard', [json], 'application/*'],
  ['wildProfile', profiles(1), 'application/*'],
  ['global', [json], '*/*'],
  ['wildMixed', [json, 'application/xml', 'application/zip'], 'application/*'],
  ['wild50', [json], 'application/*', 50],
  ['exact50', [json], json, 50],
  ['profile50', profiles(1), json, 50],
];

function operation(name, decl = json, count = 1) {
  const content = {};
  for (let i = 1; i < count; i++)
    content['application/vnd.a' + i + '+json'] = {
      schema: { type: 'array', items: { type: 'integer' } },
    };
  if (name === 'wildMixed') {
    for (const type of ['*/*', 'image/*', 'application/pdf'])
      content[type] = { schema: { type: 'string' } };
  }
  content[decl] = { schema: { type: 'object' } };
  return {
    requestBody: { content },
    responses: { 200: { description: 'OK' } },
  };
}

function requestRunner(dist, schema, headers) {
  const { RequestValidator } = require(
    path.resolve(dist, 'middlewares/openapi.request.validator'),
  );
  const doc = {
    openapi: '3.1.0',
    info: { title: 'example', version: '1' },
    paths: { '/items': { post: schema } },
  };
  const validator = new RequestValidator(doc, { formats: {}, strict: false });
  let accepted = 0;
  const next = () => {
    accepted++;
  };
  return {
    run(i) {
      validator.validate(
        {
          params: {},
          query: {},
          body: {},
          originalUrl: '/items',
          method: 'POST',
          headers: { 'content-type': headers[i % headers.length] },
          openapi: { schema, expressRoute: '/items', pathParams: {} },
        },
        null,
        next,
      );
    },
    check(total) {
      assert.equal(accepted, total);
      const cache = validator.middlewareCache;
      return cache instanceof Map ? cache.size : Object.keys(cache).length;
    },
  };
}

function parserRunner(dist, schema, headers) {
  const build = loadParser(dist);
  const parse = build.bind(schema);
  const types = headers.map(build.contentType);
  let accepted = 0;
  return {
    run(i) {
      if (parse(types[i % types.length]).type === 'object') accepted++;
    },
    check(total) {
      assert.equal(accepted, total);
    },
  };
}

function sample(dist, mode) {
  const parserOnly = mode === 'parser';
  const runner = parserOnly ? parserRunner : requestRunner;
  const size = 10000;
  const warmups = 4;
  const output = {};
  for (const [name, headers, decl, count] of cases) {
    const { run, check } = runner(dist, operation(name, decl, count), headers);
    function batch(n) {
      const start = performance.now();
      for (let i = 0; i < n; i++) run(i);
      return performance.now() - start;
    }
    const firstMs = batch(headers.length);
    for (let i = 0; i < warmups; i++) batch(size);
    const samplesUs = Array.from(
      { length: 9 },
      () => (batch(size) * 1000) / size,
    );
    const entries = check(headers.length + size * (warmups + samplesUs.length));
    output[name] = { firstMs, samplesUs, entries };
  }
  return output;
}

const median = (a) => a.slice().sort((a, b) => a - b)[Math.floor(a.length / 2)];
function benchmark(args) {
  for (const arg of args) {
    if (arg.startsWith('--') && !['--json', '--parser'].includes(arg))
      throw new Error('Unknown option ' + arg);
  }
  const mode = args.includes('--parser') ? 'parser' : 'request';
  const dirs = args.filter((arg) => !arg.startsWith('--'));
  if (!dirs.length) dirs.push('./dist');
  const runs = dirs.map(() => []);
  for (let round = 0; round < 5; round++) {
    for (let j = 0; j < dirs.length; j++) {
      const k = (round + j) % dirs.length;
      const data = execFileSync(
        process.execPath,
        [__filename, '--sample', mode, path.resolve(dirs[k])],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
      );
      runs[k].push(JSON.parse(data));
    }
  }
  if (args.includes('--json')) {
    console.log(
      JSON.stringify({ node: process.version, mode, dirs, runs }, null, 2),
    );
    return;
  }
  console.log(process.version, mode, 'warm microseconds per call');
  console.table(
    cases.map(([name]) => ({
      scenario: name,
      ...Object.fromEntries(
        dirs.map((dir, i) => [
          dir,
          +median(runs[i].map((r) => median(r[name].samplesUs))).toFixed(3),
        ]),
      ),
    })),
  );
  console.log('First pass through 250 distinct profiles');
  console.table(
    dirs.map((dist, i) => ({
      dist,
      ms: +median(runs[i].map((r) => r.cycle250.firstMs)).toFixed(2),
      entries: runs[i][0].cycle250.entries,
    })),
  );
}
if (process.argv[2] === '--sample')
  console.log(JSON.stringify(sample(process.argv[4], process.argv[3])));
else benchmark(process.argv.slice(2));
