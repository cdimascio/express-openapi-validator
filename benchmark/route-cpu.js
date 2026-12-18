// From the repository root: node benchmark/route-cpu.js
// Requires both commits in local Git history and dependencies installed.
// Set BENCH_REQUESTS=100000 for longer measurement windows.
// The server runs in a fresh child process so CPU excludes the HTTP client.
const { fork, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const os = require('node:os');
const { performance } = require('node:perf_hooks');

const resources = [
  'users',
  'preferences',
  'orders',
  'items',
  'teams',
  'accounts',
  'events',
  'messages',
  'projects',
  'tasks',
];
const routes = resources.length * 2;
const connections = 10;
const warmup = 10000;
const count = Number(process.env.BENCH_REQUESTS ?? 30000);
if (!Number.isSafeInteger(count) || count <= 0 || count % routes !== 0) {
  throw new Error('BENCH_REQUESTS must be a positive multiple of 20');
}
const rounds = 6;
const endpoint = (i, id) =>
  '/v1/' + resources[Math.floor(i / 2)] + (i % 2 ? '/' + id : '');

function serve(root) {
  const express = require('express');
  const validator = require(path.join(root, 'dist'));
  const app = express();
  const paths = {};
  for (let i = 0; i < routes; i++) {
    paths[endpoint(i, '{id}')] = {
      get: {
        parameters:
          i % 2
            ? [
                {
                  name: 'id',
                  in: 'path',
                  required: true,
                  schema: { type: 'integer' },
                },
              ]
            : [],
        responses: {
          200: {
            description: 'OK',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['id', 'route'],
                  properties: {
                    id: { type: 'integer' },
                    route: { type: 'integer' },
                  },
                },
              },
            },
          },
        },
      },
    };
  }
  app.use(
    validator.middleware({
      apiSpec: {
        openapi: '3.1.0',
        info: { title: 'Bench', version: '1' },
        paths,
      },
      validateRequests: true,
      validateResponses: true,
    }),
  );
  for (let i = 0; i < routes; i++) {
    app.get(endpoint(i, ':id'), (req, res) =>
      res.json({ id: Number(req.params.id ?? 0), route: i }),
    );
  }
  const server = app.listen(0, '127.0.0.1', () =>
    process.send(server.address().port),
  );
  let start;
  process.on('message', (message) => {
    if (message === 'start') {
      start = process.cpuUsage();
      process.send('ready');
    } else {
      const { user, system } = process.cpuUsage(start);
      process.send(user + system);
    }
  });
  process.on('disconnect', () => server.close());
}

async function load(port, agent, n) {
  let sent = 0;
  const durations = [];
  async function client() {
    while (sent < n) {
      const id = ++sent;
      const route = (id - 1) % routes;
      const start = performance.now();
      await new Promise((resolve, reject) => {
        http
          .get(
            {
              host: '127.0.0.1',
              port,
              agent,
              path: endpoint(route, id),
            },
            (res) => {
              let body = '';
              res.on('data', (chunk) => (body += chunk));
              res.on('error', reject);
              res.on('end', () => {
                if (
                  res.statusCode !== 200 ||
                  body !== JSON.stringify({ id: route % 2 ? id : 0, route })
                ) {
                  reject(
                    new Error(
                      'Unexpected response ' + res.statusCode + ' ' + body,
                    ),
                  );
                } else resolve();
              });
            },
          )
          .on('error', reject);
      });
      durations.push(performance.now() - start);
    }
  }
  await Promise.all(Array.from({ length: connections }, client));
  return durations;
}

async function measure(root) {
  const agent = new http.Agent({ keepAlive: true, maxSockets: connections });
  const child = fork(__filename, ['serve', root], {
    env: { ...process.env, NODE_ENV: 'production' },
  });
  const receive = async () => {
    const [value] = await once(child, 'message');
    if (value === undefined) throw new Error('Server exited early');
    return value;
  };
  try {
    const port = await receive();
    await load(port, agent, warmup);
    child.send('start');
    await receive();
    const start = performance.now();
    const times = await load(port, agent, count);
    const elapsed = performance.now() - start;
    child.send('stop');
    const cpu = await receive();
    times.sort((a, b) => a - b);
    return {
      cpuUs: cpu / count,
      requestsPerSecond: (count * 1000) / elapsed,
      p95Ms: times[Math.floor(count * 0.95)],
    };
  } finally {
    agent.destroy();
    if (child.connected) child.disconnect();
    if (child.exitCode === null) await once(child, 'exit');
  }
}

async function main() {
  const refs = ['4bb1684d', '6fa9cb04'];
  console.log({
    node: process.version,
    express: require('express/package.json').version,
    cpu: os.cpus()[0].model,
    routes,
    connections,
    warmup,
    count,
    rounds,
  });
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'eov-cpu-'));
  try {
    const roots = refs.map((ref) => {
      const root = path.join(scratch, ref);
      fs.mkdirSync(root);
      const archive = execFileSync(
        'git',
        ['archive', ref, 'src', 'typings', 'tsconfig.json'],
        { maxBuffer: 10000000 },
      );
      execFileSync('tar', ['-xf', '-', '-C', root], { input: archive });
      fs.symlinkSync(
        path.resolve('node_modules'),
        path.join(root, 'node_modules'),
        'dir',
      );
      execFileSync(
        path.resolve('node_modules/.bin/tsc'),
        ['--sourceMap', 'false'],
        { cwd: root, stdio: 'inherit' },
      );
      return root;
    });
    const results = [[], []];
    for (let round = 0; round < rounds; round++) {
      for (const i of round % 2 ? [1, 0] : [0, 1]) {
        const sample = await measure(roots[i]);
        results[i].push(sample);
        console.log(round + 1, refs[i], JSON.stringify(sample));
      }
    }
    const median = (rows, key) => {
      const values = rows.map((row) => row[key]).sort((a, b) => a - b);
      return (values[rounds / 2 - 1] + values[rounds / 2]) / 2;
    };
    for (const key of Object.keys(results[0][0])) {
      const [before, after] = results.map((rows) => median(rows, key));
      console.log(key, {
        before,
        after,
        changePercent: 100 * (after / before - 1),
      });
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}
if (process.argv[2] === 'serve') serve(process.argv[3]);
else
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
