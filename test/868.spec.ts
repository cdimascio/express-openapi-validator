import * as express from 'express';
import * as request from 'supertest';
import { expect } from 'chai';
import * as OpenApiValidator from '../src';
import { OpenAPIV3 } from '../src/framework/types';

describe('#868 - path parameters in security handlers', () => {
  const apiSpec: OpenAPIV3.DocumentV3 = {
    openapi: '3.0.3',
    info: { title: 'Security path parameters', version: '1.0.0' },
    components: {
      securitySchemes: {
        token: { type: 'apiKey', in: 'header', name: 'X-Token' },
      },
    },
    paths: {
      '/items/{id}': {
        get: {
          security: [{ token: [] }],
          parameters: [
            {
              name: 'id',
              in: 'path',
              required: true,
              schema: { type: 'integer' },
            },
          ],
          responses: { 200: { description: 'ok' } },
        },
      },
      '/names/{name}': {
        get: {
          security: [{ token: [] }],
          parameters: [
            {
              name: 'name',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
          ],
          responses: { 200: { description: 'ok' } },
        },
      },
      '/status': {
        get: {
          security: [{ token: [] }],
          responses: { 200: { description: 'ok' } },
        },
      },
    },
  };

  let app: express.Application;
  let seen: Record<string, string>[];

  beforeEach(() => {
    seen = [];
    app = express();
    app.use(
      OpenApiValidator.middleware({
        apiSpec,
        validateSecurity: {
          handlers: {
            token: async (req) => {
              seen.push({ ...req.params });
              if (req.params.id === '9') {
                req.params.id = 'changed';
              }
              // Authorization must be able to inspect the requested resource.
              return req.params.id !== '8';
            },
          },
        },
      }),
    );
    app.get('/items/:id', (req, res) => {
      res.json(req.params);
    });
    app.get('/names/:name', (req, res) => {
      res.json(req.params);
    });
    app.get('/status', (req, res) => {
      res.json(req.params);
    });
    app.use((err, req, res, next) => {
      res.status(err.status ?? 500).json({ message: err.message });
    });
  });

  it('exposes raw path params before request validation and coercion', async () => {
    await request(app)
      .get('/items/7')
      .set('X-Token', 'test')
      .expect(200, { id: 7 });
    expect(seen).to.deep.equal([{ id: '7' }]);
  });

  it('allows a security handler to deny access using a path parameter', async () => {
    await request(app).get('/items/8').set('X-Token', 'test').expect(401);
    expect(seen).to.deep.equal([{ id: '8' }]);
  });

  it('still rejects invalid path parameters during request validation', async () => {
    await request(app).get('/items/no').set('X-Token', 'test').expect(400);
    expect(seen).to.deep.equal([{ id: 'no' }]);
  });

  it('keeps security handler mutations out of path validation metadata', async () => {
    await request(app)
      .get('/items/9')
      .set('X-Token', 'test')
      .expect(200, { id: 9 });
    expect(seen).to.deep.equal([{ id: '9' }]);
  });

  it('provides decoded string path parameters', async () => {
    await request(app)
      .get('/names/Alice%20Smith')
      .set('X-Token', 'test')
      .expect(200, { name: 'Alice Smith' });
    expect(seen).to.deep.equal([{ name: 'Alice Smith' }]);
  });

  it('does not add parameters to a static route', async () => {
    await request(app).get('/status').set('X-Token', 'test').expect(200, {});
    expect(seen).to.deep.equal([{}]);
  });
});
