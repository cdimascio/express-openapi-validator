import { expect } from 'chai';
import * as request from 'supertest';
import { createApp } from './common/app';
import { AppWithServer } from './common/app.common';
import { OpenAPIV3 } from '../src/framework/types';

describe('#734 - omitted deepObject query params', () => {
  let app: AppWithServer;

  const sort = {
    type: 'object',
    required: ['field'],
    properties: { field: { type: 'string' }, order: { type: 'string' } },
  };
  const paging = {
    type: 'object',
    properties: { page: { type: 'integer', default: 0 } },
  };
  const operation = (schema: object, required = false) => ({
    get: {
      parameters: [
        { name: 'q', in: 'query', style: 'deepObject', required, schema },
      ],
      responses: { '200': { description: 'ok' } },
    },
  });

  before(async () => {
    const apiSpec = {
      openapi: '3.0.3',
      info: { title: 'deepObject', version: '1.0.0' },
      servers: [{ url: '/v1' }],
      paths: {
        '/inner_required': operation(sort),
        '/no_required': operation({ ...sort, required: undefined }),
        '/ref': operation({ $ref: '#/components/schemas/Sort' }),
        '/required': operation(sort, true),
        '/one_of': operation({ oneOf: [sort] }),
        '/falsy_defaults': operation({
          type: 'object',
          properties: {
            page: { type: 'integer', default: 0 },
            all: { type: 'boolean', default: false },
          },
        }),
        '/all_of_defaults': operation({
          type: 'object',
          properties: { field: { type: 'string' } },
          allOf: [{ $ref: '#/components/schemas/Paging' }],
        }),
        '/circular_self': operation({ $ref: '#/components/schemas/Self' }),
        '/circular_pair': operation({ $ref: '#/components/schemas/Left' }),
        '/two_params': {
          get: {
            parameters: [
              { name: 'q', in: 'query', style: 'deepObject', schema: sort },
              { name: 'p', in: 'query', style: 'deepObject', schema: paging },
            ],
            responses: { '200': { description: 'ok' } },
          },
        },
      },
      components: {
        schemas: {
          Sort: sort,
          Paging: paging,
          Self: { ...sort, allOf: [{ $ref: '#/components/schemas/Self' }] },
          Left: { ...sort, allOf: [{ $ref: '#/components/schemas/Right' }] },
          Right: { allOf: [{ $ref: '#/components/schemas/Left' }] },
        },
      },
    } as unknown as OpenAPIV3.DocumentV3;
    app = await createApp({ apiSpec }, 3005, (app) =>
      app.use(app.basePath, (req, res) => {
        res.json({ keys: Object.keys(req.query), query: req.query });
      }),
    );
  });

  after(() => app.server.close());

  const get = (path: string, status = 200) =>
    request(app).get(`${app.basePath}${path}`).expect(status);

  for (const path of [
    '/inner_required',
    '/no_required',
    '/ref',
    '/one_of',
    '/circular_self',
    '/circular_pair',
  ]) {
    it(`should not add an omitted param to req.query for ${path}`, async () => {
      for (const url of [path, `${path}?q=`]) {
        const { body } = await get(url);
        expect(body).to.deep.equal({ keys: [], query: {} });
      }
    });
  }

  it('should still validate a param that is present', async () => {
    const { body } = await get('/inner_required?q[order]=asc', 400);
    expect(body.message).to.contain("must have required property 'field'");
  });

  it('should reject an omitted param that is required', async () => {
    const { body } = await get('/required', 400);
    expect(body.message).to.contain("must have required property 'q'");
  });

  it('should apply falsy property defaults', async () => {
    const { body } = await get('/falsy_defaults');
    expect(body.query).to.deep.equal({ q: { page: 0, all: false } });
  });

  it('should apply property defaults declared in allOf', async () => {
    const { body } = await get('/all_of_defaults');
    expect(body.query).to.deep.equal({ q: { page: 0 } });
  });

  it('should apply defaults only to the param that declares them', async () => {
    const { body } = await get('/two_params');
    expect(body.query).to.deep.equal({ p: { page: 0 } });
  });
});
