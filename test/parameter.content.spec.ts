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

describe('parameters with JSON content and OpenAPI 3.1 $id resources', () => {
  let app: AppWithServer;

  const base = 'https://example.com';
  // One object in two resources. Its reference means something else in each.
  const shared = { $ref: 'shared' };
  const components = {
    // Relative references outside a resource would find these schemas.
    Foo: { $id: 'foo', type: 'object' },
    Bar: { $id: 'bar', type: 'string' },
    Anchored: { $anchor: 'text', type: 'object' },
    First: {
      $id: `${base}/first/`,
      $defs: { S: { $id: 'shared', type: 'object' } },
      allOf: [shared],
    },
    Second: {
      $id: `${base}/second/`,
      $defs: { S: { $id: 'shared', description: 'any value' } },
      allOf: [shared],
    },
  };
  const strings = {
    relativeRef: {
      $id: `${base}/resource`,
      $defs: { S: { $id: 'foo', type: 'string' } },
      $ref: 'foo',
    },
    nestedId: {
      $id: `${base}/a/root`,
      anyOf: [
        {
          $id: 'b/nested',
          $defs: { S: { $id: 'foo', type: 'string' } },
          $ref: 'foo',
        },
      ],
    },
    anchor: {
      $id: `${base}/anchor`,
      $defs: { S: { $anchor: 'text', type: 'string' } },
      allOf: [{ $ref: '#text' }],
    },
    // Only the first alternative requires an object.
    sharedObject: {
      anyOf: [{ $ref: `${base}/first/` }, { $ref: `${base}/second/` }],
    },
  };
  const containers = {
    relativeRef: {
      $id: `${base}/container`,
      $defs: { S: { $id: 'bar', type: 'object' } },
      $ref: 'bar',
    },
    pointer: {
      $id: `${base}/pointer`,
      $defs: { S: { type: 'object' } },
      allOf: [{ $ref: '#/$defs/S' }],
    },
    sharedObject: {
      allOf: [{ $ref: `${base}/second/` }, { $ref: `${base}/first/` }],
    },
  };
  const cyclic = {
    $id: `${base}/cycle`,
    allOf: [{ type: 'object' }, { $ref: 'cycle' }],
  };
  const dynamicCycles = {
    direct: {
      $id: `${base}/dynamic-cycle`,
      $dynamicAnchor: 'node',
      type: 'object',
      $dynamicRef: '#node',
    },
    composed: {
      $id: `${base}/dynamic-composed-cycle`,
      $dynamicAnchor: 'node',
      allOf: [{ type: 'object' }, { $dynamicRef: '#node' }],
    },
  };
  const dynamicTree = {
    $id: `${base}/dynamic-tree`,
    $dynamicAnchor: 'node',
    type: 'object',
    properties: { child: { $dynamicRef: '#node' } },
  };
  // Not a component, so each operation holds its own resource.
  const inline = {
    $id: `${base}/inline/`,
    $defs: { S: { $id: 'target', type: 'object' } },
    $ref: 'target',
  };

  const schemas: Record<string, object> = { ...components };
  const paths = {};
  const operation = (location: string, schema: object) => ({
    parameters: [
      {
        name: 'filter',
        in: location,
        content: { 'application/json': { schema } },
      },
    ],
    responses: { 200: { description: 'ok' } },
  });
  const addComponent = (path: string, name: string, schema: object) => {
    schemas[name] = schema;
    ['header', 'cookie'].forEach((location) => {
      const ref = { $ref: `#/components/schemas/${name}` };
      paths[`/${path}/${location}`] = { get: operation(location, ref) };
    });
  };
  Object.entries(strings).forEach(([kind, schema]) =>
    addComponent(`string/${kind}`, `String_${kind}`, schema),
  );
  Object.entries(containers).forEach(([kind, schema]) =>
    addComponent(`container/${kind}`, `Container_${kind}`, schema),
  );
  addComponent('cyclic', 'Cyclic', cyclic);
  Object.entries(dynamicCycles).forEach(([kind, schema]) =>
    addComponent(`cyclic/dynamic/${kind}`, `DynamicCycle_${kind}`, schema),
  );
  addComponent('dynamic/tree', 'DynamicTree', dynamicTree);
  paths['/inline/header'] = {
    post: {
      ...operation('header', inline),
      requestBody: {
        content: {
          'application/json': { schema: { type: 'object' } },
          'text/plain': { schema: { type: 'string' } },
        },
      },
    },
  };

  before(async () => {
    const apiSpec = {
      openapi: '3.1.0',
      info: { title: 'Parameter content', version: '1.0.0' },
      servers: [{ url: '/v1' }],
      paths,
      components: { schemas },
    } as unknown as OpenAPIV3.DocumentV3_1;
    app = await createApp({ apiSpec }, 3005, (app) => {
      Object.keys(paths).forEach((path) => {
        app.all(`/v1${path}`, (req, res) => {
          const { filter } = path.endsWith('header')
            ? req.headers
            : req.cookies;
          res.json(filter ?? null);
        });
      });
    });
  });

  after(() => {
    app.server.close();
  });

  const json = '{"id":1}';
  // cookie-parser decodes a j: cookie, here to the string '{"id":1}'.
  const cookie = `filter=${encodeURIComponent('j:' + JSON.stringify(json))}`;

  Object.keys(strings).forEach((kind) => {
    it(`should not parse a header that may be a string (${kind})`, async () => {
      const res = await request(app)
        .get(`/v1/string/${kind}/header`)
        .set('filter', json)
        .expect(200);
      expect(res.body).to.equal(json);
    });

    it(`should keep a decoded cookie that may be a string (${kind})`, async () => {
      const res = await request(app)
        .get(`/v1/string/${kind}/cookie`)
        .set('Cookie', cookie)
        .expect(200);
      expect(res.body).to.equal(json);
    });
  });

  Object.keys(containers).forEach((kind) => {
    it(`should parse a header that must be an object (${kind})`, async () => {
      const res = await request(app)
        .get(`/v1/container/${kind}/header`)
        .set('filter', json)
        .expect(200);
      expect(res.body).to.deep.equal({ id: 1 });
    });
  });

  it('should not parse a header whose schema refers to itself by a relative reference', async () => {
    await request(app).get('/v1/cyclic/header').set('filter', json).expect(400);
  });

  Object.keys(dynamicCycles).forEach((kind) => {
    it(`should not parse a header with a same-instance dynamic cycle (${kind})`, async () => {
      await request(app)
        .get(`/v1/cyclic/dynamic/${kind}/header`)
        .set('filter', json)
        .expect(400);
    });

    it(`should not parse a cookie with a same-instance dynamic cycle (${kind})`, async () => {
      await request(app)
        .get(`/v1/cyclic/dynamic/${kind}/cookie`)
        .set('Cookie', `filter=${encodeURIComponent(json)}`)
        .expect(400);
    });

    it(`should accept an omitted optional parameter with a dynamic cycle (${kind})`, async () => {
      await request(app).get(`/v1/cyclic/dynamic/${kind}/header`).expect(200);
      await request(app).get(`/v1/cyclic/dynamic/${kind}/cookie`).expect(200);
    });
  });

  it('should still parse a container with a productive dynamic reference in a property', async () => {
    const tree = { child: { child: {} } };
    const res = await request(app)
      .get('/v1/dynamic/tree/header')
      .set('filter', JSON.stringify(tree))
      .expect(200);
    expect(res.body).to.deep.equal(tree);
  });

  it('should resolve an inline resource each time its operation is compiled', async () => {
    // Every body media type compiles the operation again.
    for (const [type, body] of [
      ['application/json', '{}'],
      ['text/plain', 'text'],
    ]) {
      const res = await request(app)
        .post('/v1/inline/header')
        .set('filter', json)
        .set('Content-Type', type)
        .send(body)
        .expect(200);
      expect(res.body).to.deep.equal({ id: 1 });
    }
  });
});
