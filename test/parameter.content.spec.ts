import * as request from 'supertest';
import { expect } from 'chai';
import { createApp } from './common/app';
import { AppWithServer } from './common/app.common';
import { OpenAPIV3 } from '../src/framework/types';

describe('parameters with JSON content', () => {
  let app: AppWithServer;

  const objectSchema: OpenAPIV3.SchemaObject = {
    type: 'object',
    required: ['id'],
    properties: { id: { type: 'integer' } },
  };
  const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
  const containerSchemas = {
    array: { type: 'array', items: { type: 'integer' } },
    refContainer: ref('Ids'),
    allOfContainer: { allOf: [ref('Ids'), { description: 'ids' }] },
    oneOfContainer: { oneOf: [ref('Filter'), ref('Ids')] },
    anyOfContainer: { anyOf: [ref('Filter'), ref('Ids')] },
  };
  const unparsedSchemas = {
    string: { type: 'string' },
    ref: ref('Text'),
    allOf: { allOf: [ref('Text')] },
    untyped: {},
  };

  const parameter = (
    name: string,
    location: string,
    schema: object = objectSchema,
  ): OpenAPIV3.ParameterObject => ({
    name,
    in: location,
    required: true,
    content: {
      'application/json': {
        schema,
      },
    },
  });

  const operation = (parameters: OpenAPIV3.ParameterObject[]) => ({
    get: { parameters, responses: { 200: { description: 'ok' } } },
  });

  const apiSpec: OpenAPIV3.DocumentV3 = {
    openapi: '3.0.0',
    info: { title: 'Parameter content', version: '1.0.0' },
    servers: [{ url: '/v1' }],
    paths: {
      '/query': operation([parameter('filter', 'query')]),
      '/header': operation([parameter('X-Filter', 'header')]),
      '/cookie': operation([parameter('filter', 'cookie')]),
      '/path/{filter}': operation([parameter('filter', 'path')]),
    },
    components: {
      schemas: {
        Text: { type: 'string' },
        Filter: objectSchema,
        Ids: { type: 'array', items: { type: 'integer' } },
        // Each schema leads back to the other without consuming any input.
        CycleA: { anyOf: [ref('CycleB'), ref('Filter')] },
        CycleB: { anyOf: [ref('CycleA'), ref('Filter')] },
        // No value can pass this schema. Only the type check stops a string.
        SelfAllOf: { allOf: [{ type: 'object' }, ref('SelfAllOf')] },
      },
    },
  };
  const schemas = {
    ...containerSchemas,
    ...unparsedSchemas,
    strings: { type: 'array', items: { type: 'string' } },
    selfAllOf: ref('SelfAllOf'),
  };
  Object.entries(schemas).forEach(([kind, schema]) => {
    Object.assign(apiSpec.paths, {
      [`/${kind}/query`]: operation([parameter('filter', 'query', schema)]),
      [`/${kind}/header`]: operation([parameter('X-Filter', 'header', schema)]),
      [`/${kind}/cookie`]: operation([parameter('filter', 'cookie', schema)]),
      [`/${kind}/path/{filter}`]: operation([
        parameter('filter', 'path', schema),
      ]),
    });
  });

  ['header', 'cookie'].forEach((location) => {
    apiSpec.paths[`/cycle/${location}`] = operation([
      { ...parameter('filter', location, ref('CycleA')), required: false },
    ]);
  });

  before(async () => {
    app = await createApp(
      { apiSpec },
      3005,
      (app) => {
        ['', '/cycle', ...Object.keys(schemas).map((k) => `/${k}`)].forEach(
          (k) => {
            app.get(`/v1${k}/query`, (req, res) => {
              res.json(req.query.filter);
            });
            app.get(`/v1${k}/header`, (req, res) => {
              res.json(req.headers['x-filter'] ?? null);
            });
            app.get(`/v1${k}/cookie`, (req, res) => {
              res.json(req.cookies.filter ?? null);
            });
            app.get(`/v1${k}/path/:filter`, (req, res) => {
              res.json(req.params.filter);
            });
          },
        );
      },
      true,
    );
  });

  after(() => {
    app.server.close();
  });

  const send = (location: string, json: string, base = '/v1') => {
    const encoded = encodeURIComponent(json);
    switch (location) {
      case 'query':
        return request(app).get(`${base}/query?filter=${encoded}`);
      case 'header':
        return request(app).get(`${base}/header`).set('X-Filter', json);
      case 'cookie':
        return request(app)
          .get(`${base}/cookie`)
          .set('Cookie', `filter=${encoded}`);
      default:
        return request(app).get(`${base}/path/${encoded}`);
    }
  };

  ['query', 'header', 'cookie', 'path'].forEach((location) => {
    it(`should parse a JSON ${location} parameter`, async () => {
      const res = await send(location, '{"id":1}').expect(200);
      expect(res.body).to.deep.equal({ id: 1 });
    });

    it(`should validate a JSON ${location} parameter`, async () => {
      const res = await send(location, '{"id":"x"}').expect(400);
      expect(res.body.errors[0].message).to.equal('must be integer');
    });
  });

  Object.keys(containerSchemas).forEach((kind) => {
    ['query', 'header', 'cookie', 'path'].forEach((location) => {
      it(`should parse a JSON array in a ${location} parameter (${kind} schema)`, async () => {
        const base = `/v1/${kind}`;
        const res = await send(location, '[1,2]', base).expect(200);
        expect(res.body).to.deep.equal([1, 2]);
        await send(location, '["x"]', base).expect(400);
      });
    });
  });

  // cookie-parser decodes a cookie with the j: prefix before validation.
  ['array', 'refContainer', 'anyOfContainer'].forEach((kind) => {
    it(`should accept a cookie that is already an array (${kind} schema)`, async () => {
      const res = await send('cookie', 'j:[1]', `/v1/${kind}`).expect(200);
      expect(res.body).to.deep.equal([1]);
    });
  });

  it('should not parse the contents of a cookie that is already an array', async () => {
    const res = await send('cookie', 'j:["[]"]', '/v1/strings').expect(200);
    expect(res.body).to.deep.equal(['[]']);
  });

  it('should accept a cookie that is already an object', async () => {
    const res = await send('cookie', 'j:{"id":1}').expect(200);
    expect(res.body).to.deep.equal({ id: 1 });
  });

  ['header', 'cookie'].forEach((location) => {
    it(`should allow omitting an optional ${location} parameter with a cyclic reference`, async () => {
      const res = await request(app).get(`/v1/cycle/${location}`).expect(200);
      expect(res.body).to.equal(null);
    });
  });

  ['header', 'cookie', 'path'].forEach((location) => {
    it(`should not parse a ${location} parameter whose schema refers to itself`, async () => {
      await send(location, '{"id":1}', '/v1/selfAllOf').expect(400);
    });
  });

  Object.keys(unparsedSchemas).forEach((kind) => {
    ['header', 'cookie', 'path'].forEach((location) => {
      it(`should not parse a ${location} parameter that may be a string (${kind} schema)`, async () => {
        for (const value of ['123', 'true', 'null', '"abc"', '{"id":1}']) {
          const res = await send(location, value, `/v1/${kind}`).expect(200);
          expect(res.body).to.equal(value);
        }
      });
    });

    it(`should parse a query parameter that may be a string (${kind} schema)`, async () => {
      const res = await send('query', '"abc"', `/v1/${kind}`).expect(200);
      expect(res.body).to.equal('abc');
    });
  });
});
