import * as express from 'express';
import * as request from 'supertest';
import { expect } from 'chai';
import * as OpenApiValidator from '../src';
import { OpenApiSpecLoader } from '../src/framework/openapi.spec.loader';

describe('#758 - path item aliases', () => {
  for (const version of ['3.0.3', '3.1.0']) {
    for (const operationHandlers of [false, true]) {
      it(`discovers and validates aliases (${version}, auto handlers: ${operationHandlers})`, async () => {
        const apiSpec = {
          openapi: version,
          info: { title: 'Path aliases', version: '1.0.0' },
          paths: {
            // Put the alias first so resolution cannot depend on path order.
            '/item/{id}': {
              $ref: version === '3.0.3'
                ? '#/paths/~1items~1{id}'
                : '#/paths/~1items~1%7Bid%7D',
            },
            '/items/{id}': {
              parameters: [
                {
                  name: 'id',
                  in: 'path',
                  required: true,
                  schema: { type: 'integer' },
                },
              ],
              get: { responses: { 200: { description: 'OK' } } },
            },
          },
        } as any;
        const app = express();
        app.use(OpenApiValidator.middleware({
          apiSpec,
          operationHandlers: operationHandlers ? {
            basePath: '',
            resolver: () => (req, res) => res.json({ id: req.params.id }),
          } : false,
        }));
        if (!operationHandlers) {
          app.get(['/items/:id', '/item/:id'], (req, res) => {
            res.json({ id: req.params.id });
          });
        }
        app.use((err, req, res, next) => {
          if (err.headers) res.set(err.headers);
          res.status(err.status ?? 500).json({ message: err.message });
        });

        await request(app).get('/items/7').expect(200, { id: 7 });
        await request(app).get('/item/7').expect(200, { id: 7 });
        await request(app).get('/item/nope').expect(400);
        await request(app).post('/item/7').expect(405).expect('Allow', 'GET');

        const { routes } = await new OpenApiSpecLoader({ apiDoc: apiSpec }).load();
        const alias = routes.filter((route) => route.openApiRoute === '/item/{id}');
        expect(alias.map((route) => route.method)).to.deep.equal(['GET']);
        expect(alias[0].pathParams).to.deep.equal(['id']);
      });
    }
  }

  it('discovers a chain of aliases ending in a 3.1 component path item', async () => {
    const apiSpec = {
      openapi: '3.1.0',
      info: { title: 'Path aliases', version: '1.0.0' },
      paths: {
        '/first': { $ref: '#/paths/~1second' },
        '/second': { $ref: '#/components/pathItems/Item' },
      },
      components: {
        pathItems: {
          Item: { get: { responses: { 200: { description: 'OK' } } } },
        },
      },
    } as any;
    const app = express();
    app.use(OpenApiValidator.middleware({
      apiSpec,
      operationHandlers: {
        basePath: '',
        resolver: () => (req, res) => res.json({ path: req.path }),
      },
    }));
    app.use((err, req, res, next) =>
      res.status(err.status ?? 500).json({ message: err.message }),
    );
    await request(app).get('/first').expect(200, { path: '/first' });
    await request(app).get('/second').expect(200, { path: '/second' });
  });
});
