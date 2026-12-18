import * as express from 'express';
import * as request from 'supertest';
import { middleware } from '../src';
import { OpenAPIV3, OpenApiRequest } from '../src/framework/types';

const json = 'application/json';
const vendor = 'application/vnd.app+json';
const required: OpenAPIV3.SchemaObject = {
  type: 'object',
  required: ['x'],
  properties: { x: { type: 'string' } },
};

function spec(media: string, schema: OpenAPIV3.SchemaObject, id?: string) {
  return {
    openapi: '3.1.0' as const,
    info: { title: 'Items', summary: 'Cache isolation', version: '1' },
    webhooks: {},
    components: {
      schemas: id ? { Other: { $id: id, type: 'object' as const } } : {},
    },
    paths: {
      '/items': {
        post: {
          requestBody: { required: true, content: { [media]: { schema } } },
          responses: { 204: { description: 'Accepted' } },
        },
        get: {
          responses: {
            200: {
              description: 'Item',
              content: { [json]: { schema: required } },
            },
          },
        },
      },
    },
  };
}

function routes(app: express.Application) {
  app.post(['/items', '/v1/items'], (_req, res) => {
    res.sendStatus(204);
  });
  app.get('/items', (req, res) => {
    res.json(req.get('x-valid') ? { x: 'ok' } : {});
  });
  app.use(((err, _req, res, _next) => {
    res.status(err.status || 500).send(err.message);
  }) as express.ErrorRequestHandler);
  return request(app);
}

describe('validator cache isolation', () => {
  for (const mountedFirst of [true, false]) {
    it(`isolates stacked specs when the ${mountedFirst ? 'mounted' : 'root'} route warms first`, async () => {
      const app = express();
      app.use(express.json({ type: [json, vendor] }));
      app.use(
        '/v1',
        middleware({
          apiSpec: spec(json, { type: 'object' }),
          useRequestUrl: true,
        }),
      );
      app.use(
        middleware({
          apiSpec: spec(vendor, { type: 'array', items: { type: 'string' } }),
          ignoreUndocumented: true,
        }),
      );
      const client = routes(app);
      const mounted = () => client.post('/v1/items').send({}).expect(204);
      const root = () =>
        client
          .post('/items')
          .set('Content-Type', vendor)
          .send(['ok'])
          .expect(204);
      if (mountedFirst) await mounted();
      else await root();
      await client
        .post('/items')
        .set('Content-Type', vendor)
        .send({})
        .expect(400, /must be array/);
      await mounted();
      await root();
      await client
        .post('/v1/items')
        .send([])
        .expect(400, /must be object/);
    });
  }

  for (const deep of [false, true]) {
    it(`validates copied metadata (deep: ${deep})`, async () => {
      const app = express();
      app.use(express.json());
      const stack = middleware({
        apiSpec: spec(json, required),
        validateResponses: true,
      });
      const copy: express.RequestHandler = (req: OpenApiRequest, _res, next) => {
        req.openapi = deep
          ? JSON.parse(JSON.stringify(req.openapi))
          : { ...req.openapi };
        next();
      };
      // Simulate an application hook between route matching and validation.
      const index = stack.findIndex((handler) => handler.name === 'requestMiddleware');
      app.use(stack.slice(0, index), copy, stack.slice(index));
      const client = routes(app);
      await client.post('/items').send({}).expect(400, /required property 'x'/);
      await client.post('/items').send({ x: 'ok' }).expect(204);
      await client.get('/items').expect(500, /required property 'x'/);
      await client.get('/items').set('x-valid', '1').expect(200);
    });
  }

  it('does not look up a request validator by a component $id', async () => {
    const app = express();
    app.use(express.json());
    app.use(middleware({ apiSpec: spec(json, required, '0-POST-/items') }));
    const client = routes(app);
    await client
      .post('/items')
      .send({})
      .expect(400, /required property 'x'/);
    await client.post('/items').send({ x: 'ok' }).expect(204);
  });

  it('does not look up a response validator by a component $id', async () => {
    const app = express();
    app.use(
      middleware({
        apiSpec: spec(json, required, 'GET-/items-200-application/json'),
        validateResponses: true,
      }),
    );
    const client = routes(app);
    await client.get('/items').expect(500, /required property 'x'/);
    await client.get('/items').set('x-valid', '1').expect(200, { x: 'ok' });
  });
});
