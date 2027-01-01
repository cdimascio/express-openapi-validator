import * as express from 'express';
import * as request from 'supertest';
import { expect } from 'chai';
import { middleware } from '../src';
import { BasePath } from '../src/framework/base.path';

const versions = ['3.0.3', '3.1.0'];

function apiSpec(openapi: string, serverUrl: string, operationPath: string) {
  return {
    openapi,
    info: { version: '1.0.0', title: 'review regressions' },
    servers: [
      {
        url: serverUrl,
        variables: { version: { default: 'v1' } },
      },
    ],
    paths: {
      [operationPath]: {
        get: { responses: { '200': { description: 'ok' } } },
      },
    },
  };
}

function appWithOperationHandler(
  openapi: string,
  serverUrl: string,
  operationPath: string,
  mountPath?: string,
) {
  const app = express();
  const validator = middleware({
    apiSpec: apiSpec(openapi, serverUrl, operationPath) as any,
    operationHandlers: {
      basePath: '.',
      resolver: () => (_req, res) => res.json({ handled: true }),
    },
  });
  if (mountPath === undefined) app.use(validator);
  else app.use(mountPath, validator);
  app.use((err, _req, res, _next) =>
    res.status(err.status || 500).json({ message: err.message }),
  );
  return app;
}

describe('OpenApiValidator.installOperationHandlers', () => {
  for (const openapi of versions) {
    describe(`OpenAPI ${openapi} templated mounts`, () => {
      it('resolves a mount covering only part of the templated server path', async () => {
        for (const version of ['v1', 'v2']) {
          const partial = appWithOperationHandler(
            openapi,
            '/api/{version}/store',
            '/ping',
            `/api/${version}`,
          );
          await request(partial)
            .get(`/api/${version}/store/ping`)
            .expect(200, { handled: true });
        }
      });

      it('resolves a mount extending from the server path into the operation path', async () => {
        for (const version of ['v1', 'v2']) {
          const extending = appWithOperationHandler(
            openapi,
            '/api/{version}',
            '/store/ping',
            `/api/${version}/store`,
          );
          await request(extending)
            .get(`/api/${version}/store/ping`)
            .expect(200, { handled: true });
        }
      });

      it('resolves a full templated server path mount', async () => {
        for (const version of ['v1', 'v2']) {
          const full = appWithOperationHandler(
            openapi,
            '/api/{version}/store',
            '/ping',
            `/api/${version}/store`,
          );
          await request(full)
            .get(`/api/${version}/store/ping`)
            .expect(200, { handled: true });
        }
      });

      it('keeps an unmounted templated route intact and rejects segment-prefix lookalikes', async () => {
        const unmounted = appWithOperationHandler(
          openapi,
          '/api/{version}/store',
          '/ping',
        );
        await request(unmounted)
          .get('/api/v1/store/ping')
          .expect(200, { handled: true });

        const mounted = appWithOperationHandler(
          openapi,
          '/api/{version}/store',
          '/ping',
          '/api/v1/sto',
        );
        await request(mounted).get('/api/v1/sto/store/ping').expect(404);

        const lookalike = appWithOperationHandler(
          openapi,
          '/api/{version}/store',
          '/ping',
          '/api/v1/storefront',
        );
        await request(lookalike).get('/api/v1/storefront/ping').expect(404);
      });

      it('preserves case-sensitive templated mount matching', async () => {
        const app = express();
        app.enable('case sensitive routing');
        app.use(
          '/API/v1',
          middleware({
            apiSpec: apiSpec(openapi, '/api/{version}/store', '/ping') as any,
            operationHandlers: {
              basePath: '.',
              resolver: () => (_req, res) => {
                res.json({ route: 'openapi' });
              },
            },
          }),
        );
        app.get('/API/v1/store/ping', (_req, res) => {
          res.json({ route: 'unrelated' });
        });

        await request(app)
          .get('/API/v1/store/ping')
          .expect(200, { route: 'unrelated' });
      });

      it('retains static mounted operation handler behavior', async () => {
        const app = appWithOperationHandler(
          openapi,
          '/static',
          '/ping',
          '/static',
        );
        await request(app).get('/static/ping').expect(200, { handled: true });
      });

      it('matches the /api segment boundary and rejects /apix', async () => {
        const app = appWithOperationHandler(
          openapi,
          '/api/{version}',
          '/store/ping',
          '/api',
        );
        await request(app)
          .get('/api/v1/store/ping')
          .expect(200, { handled: true });

        const lookalike = appWithOperationHandler(
          openapi,
          '/api/{version}',
          '/store/ping',
          '/apix',
        );
        await request(lookalike).get('/apix/v1/store/ping').expect(404);
      });

      it('enforces an enum when an unconstrained dotted host variable has a similar name', async () => {
        const app = express();
        app.use(
          middleware({
            apiSpec: {
              openapi,
              info: { version: '1.0.0', title: 'review enum regression' },
              servers: [
                {
                  url: 'https://{api.version}.example.com/api/{api_version}/mirror/{api_version}',
                  variables: {
                    'api.version': { default: 'host' },
                    api_version: { default: 'v1', enum: ['v1', 'v2'] },
                  },
                },
              ],
              paths: {
                '/ping': {
                  get: { responses: { '200': { description: 'ok' } } },
                },
              },
            } as any,
            operationHandlers: {
              basePath: '.',
              resolver: () => (_req, res) => {
                res.json({ handled: true });
              },
            },
          }),
        );
        app.use((err, _req, res, _next) =>
          res.status(err.status || 500).json({ message: err.message }),
        );

        await request(app)
          .get('/api/v1/mirror/v1/ping')
          .expect(200, { handled: true });
        await request(app).get('/api/v1/mirror/unlisted/ping').expect(404);
      });
    });
  }
});

describe('BasePath.all', () => {
  it('does not replace api_version while substituting the exact api.version token', () => {
    const basePath = new BasePath({
      url: 'https://{api.version}.example.com/api/{api_version}/mirror/{api_version}',
      variables: {
        'api.version': { default: 'anything' },
        api_version: { default: 'v1', enum: ['v1', 'v2'] },
      },
    });
    expect(basePath.all()).to.deep.equal([
      '/api/v1/mirror/v1/',
      '/api/v2/mirror/v2/',
    ]);
  });
});
