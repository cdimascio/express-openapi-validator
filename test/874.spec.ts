import * as express from 'express';
import * as request from 'supertest';
import { expect } from 'chai';
import * as OpenApiValidator from '../src';
import { OpenAPIV3, OpenApiValidatorOpts } from '../src/framework/types';

describe('#874 - HEAD requests for GET operations', () => {
  it('validates a HEAD request with the get operation', async () => {
    const app = createApp();

    await request(app).head('/users?limit=5').expect(200);
    await request(app).head('/users?limit=abc').expect(400);
  });

  it('keeps path params', async () => {
    const app = createApp();

    await request(app).head('/users/7').expect(200).expect('x-id', '7');
    await request(app).head('/users/abc').expect(400);
  });

  it('runs the security handlers of the get operation', async () => {
    const app = createApp();

    await request(app).head('/private').expect(401);
    await request(app).head('/private').set('x-api-key', 'key').expect(200);
  });

  it('validates the response of the get operation', async () => {
    const app = createApp({ validateResponses: true });

    await request(app).head('/users?limit=5').expect(200);
    await request(app).head('/users?limit=5&bad=true').expect(500);
  });

  it('prefers a documented head operation', async () => {
    const app = createApp();

    await request(app).head('/documented').expect(400);
    await request(app).head('/documented?etag=a').expect(200);
    await request(app).get('/documented').expect(200);
  });

  it('returns 405 when the path has no get operation', async () => {
    const app = createApp();

    const res = await request(app).head('/orders').expect(405);
    expect(res.headers).to.have.property('allow', 'POST');
  });

  it('skips HEAD requests when ignoreUndocumented is set', async () => {
    const app = createApp({ ignoreUndocumented: true });

    await request(app).head('/users?limit=abc').expect(200);
  });
});

function createApp(opts: Partial<OpenApiValidatorOpts> = {}) {
  const app = express();
  app.use(
    OpenApiValidator.middleware({
      apiSpec: createApiSpec(),
      validateSecurity: {
        handlers: { apiKey: () => true },
      },
      ...opts,
    }),
  );
  app.get('/users', (req, res) => {
    res.json(req.query.bad ? { id: 1 } : [{ id: 1 }]);
  });
  app.get('/users/:id', (req, res) => {
    res.set('x-id', String(req.params.id)).json({ id: 1 });
  });
  app.get(['/private', '/documented'], (req, res) => {
    res.json({ id: 1 });
  });
  app.post('/orders', (req, res) => {
    res.json({ id: 1 });
  });
  app.use((err, req, res, next) => {
    res
      .status(err.status ?? 500)
      .set(err.headers ?? {})
      .json({ message: err.message });
  });
  return app;
}

function createApiSpec(): OpenAPIV3.DocumentV3 {
  const user: OpenAPIV3.SchemaObject = {
    type: 'object',
    required: ['id'],
    properties: { id: { type: 'integer' } },
  };
  const json = (schema: OpenAPIV3.SchemaObject) => ({
    '200': { description: 'ok', content: { 'application/json': { schema } } },
  });
  return {
    openapi: '3.0.3',
    info: { title: 'HEAD', version: '1.0.0' },
    paths: {
      '/users': {
        get: {
          parameters: [
            { name: 'limit', in: 'query', schema: { type: 'integer' } },
            { name: 'bad', in: 'query', schema: { type: 'boolean' } },
          ],
          responses: json({ type: 'array', items: user }),
        },
      },
      '/users/{id}': {
        get: {
          parameters: [
            {
              name: 'id',
              in: 'path',
              required: true,
              schema: { type: 'integer' },
            },
          ],
          responses: json(user),
        },
      },
      '/private': {
        get: { security: [{ apiKey: [] }], responses: json(user) },
      },
      '/documented': {
        get: { responses: json(user) },
        head: {
          parameters: [
            {
              name: 'etag',
              in: 'query',
              required: true,
              schema: { type: 'string' },
            },
          ],
          responses: { '200': { description: 'ok' } },
        },
      },
      '/orders': { post: { responses: json(user) } },
    },
    components: {
      securitySchemes: {
        apiKey: { type: 'apiKey', in: 'header', name: 'x-api-key' },
      },
    },
  };
}
