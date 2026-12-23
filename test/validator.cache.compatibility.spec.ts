import { strict as assert } from 'node:assert';
import * as express from 'express';
import * as request from 'supertest';
import { OpenApiSpecLoader } from '../src/framework/openapi.spec.loader';
import { OpenApiValidator } from '../src/openapi.validator';
import { middleware } from '../src';
import { RequestValidator } from '../src/middlewares/openapi.request.validator';
import { OpenApiRequest, OpenAPIV3 } from '../src/framework/types';
import { ResponseValidator } from '../src/middlewares/openapi.response.validator';
import { compileOnce } from '../src/middlewares/validator.cache';
import Ajv, { MissingRefError } from 'ajv';

const info = { title: 'Compatibility', version: '1' };
const errors: express.ErrorRequestHandler = (err, _req, res, _next) => {
  res.status(err.status || 500).send(err.message);
};
const json = (schema: object) => ({ 'application/json': { schema } });
const ref = { $ref: '#/components/schemas/Thing/properties/x' };

describe('validator cache compatibility', () => {
  for (const openapi of ['3.0.3', '3.1.0']) {
    for (const response of [false, true]) {
      it(`resolves composed ${response ? 'response' : 'body'} pointers in ${openapi}`, async () => {
        const content = json({
          type: 'object',
          allOf: [{ type: 'object' }],
          properties: { x: { $ref: '#/components/schemas/Second' } },
        });
        const schemas = {
          Thing: {
            type: 'object',
            properties: { x: { type: 'integer', minimum: 2 } },
          },
          Second: { allOf: [ref] },
        };
        const post = {
          ...(!response && { requestBody: { content } }),
          responses: {
            200: { description: 'OK', ...(response && { content }) },
          },
        };
        const apiSpec = {
          openapi,
          info,
          components: { schemas },
          paths: { '/items': { post } },
        };
        const app = express();
        app.use(
          express.json(),
          middleware({
            apiSpec: apiSpec as OpenAPIV3.DocumentV3,
            validateResponses: response,
          }),
        );
        app.post('/items', (req, res) => {
          res.json(req.body);
        });
        app.use(errors);
        const send = (x: number) => request(app).post('/items').send({ x });
        await send(3).expect(200, { x: 3 });
        await send(1).expect(response ? 500 : 400, /must be >= 2/);
        await send(3).expect(200, { x: 3 });
      });
    }
  }

  for (const openapi of ['3.0.3', '3.1.0']) {
    it(`resolves body and response references with ${openapi} component names and anchors`, async () => {
      const anchored = openapi === '3.1.0';
      const schemas = {
        id: { type: 'string' },
        Quantity: {
          type: 'integer',
          minimum: 2,
          ...(anchored && { $anchor: 'quantity' }),
        },
      };
      const content = json({
        type: 'object',
        allOf: [{ type: 'object' }],
        properties: {
          x: { $ref: anchored ? '#quantity' : '#/components/schemas/Quantity' },
        },
      });
      const post = {
        requestBody: { content },
        responses: { 200: { description: 'OK', content } },
      };
      const apiSpec = {
        openapi,
        info,
        components: { schemas },
        paths: { '/items': { post } },
      };
      const app = express();
      app.use(
        express.json(),
        middleware({
          apiSpec: apiSpec as OpenAPIV3.DocumentV3,
          validateResponses: true,
        }),
      );
      app.post('/items', (req, res) => {
        res.json(req.get('bad') ? { x: 1 } : req.body);
      });
      app.use(errors);
      const send = (x: number) => request(app).post('/items').send({ x });
      await send(3).expect(200, { x: 3 });
      await send(1).expect(400, /must be >= 2/);
      await send(3)
        .set('bad', '1')
        .expect(500, /must be >= 2/);
      await send(3).expect(200, { x: 3 });
    });
  }

  it('coerces a query pointer without duplicating its resource ID', async () => {
    const x = {
      $id: 'https://example.test/quantity',
      type: 'integer',
      minimum: 2,
      default: 4,
    };
    const schemas = { Thing: { type: 'object', properties: { x } } };
    const get = {
      parameters: [{ name: 'q', in: 'query', schema: ref }],
      responses: { 200: { description: 'OK' } },
    };
    const apiSpec = {
      openapi: '3.1.0',
      webhooks: {},
      info: { ...info, summary: 'Tests' },
      components: { schemas },
      paths: { '/items': { get } },
    };
    const app = express();
    app.use(middleware({ apiSpec: apiSpec as OpenAPIV3.DocumentV3_1 }));
    app.get('/items', (req, res) => {
      res.json(req.query);
    });
    app.use(errors);
    const client = request(app);
    await client.get('/items?q=3').expect(200, { q: 3 });
    await client.get('/items').expect(200, { q: 4 });
    await client.get('/items?q=1').expect(400, /must be >= 2/);
    await client.get('/items?q=3').expect(200, { q: 3 });
  });

  it('keeps relative references scoped to the identified query target', () => {
    const x = {
      $id: 'https://example.test/quantity',
      type: 'integer',
      allOf: [{ $ref: 'min' }],
    };
    const schemas = {
      Thing: { type: 'object', properties: { x } },
      Min: { $id: 'https://example.test/min', type: 'integer', minimum: 2 },
    };
    const doc = {
      openapi: '3.1.0',
      webhooks: {},
      info: { ...info, summary: 'Tests' },
      components: { schemas },
      paths: {},
    };
    const ajv = new RequestValidator(doc as OpenAPIV3.DocumentV3_1, {
      formats: {},
      strict: false,
      coerceTypes: true,
    })['ajv'];
    assert.equal(
      ajv.getSchema('#/components/schemas/Thing').schema,
      schemas.Thing,
    );
    assert.equal(ajv.getSchema(x.$id).schema, x);
    const validate = ajv.compile({
      components: doc.components,
      properties: { q: ref },
    });
    const valid = { q: '3' };
    assert(validate(valid));
    assert.deepEqual(valid, { q: 3 });
    assert.equal(validate({ q: '1' }), false);
    assert.equal(validate.errors[0].keyword, 'minimum');
  });

  function contract(key: string): OpenAPIV3.DocumentV3 {
    const Result: OpenAPIV3.SchemaObject = {
      type: 'object',
      required: [key],
      properties: { [key]: { type: 'boolean' } },
    };
    // Identical operations can resolve the same pointer against different specs.
    const content = json({
      type: 'object',
      allOf: [{ type: 'object' }],
      properties: { data: { $ref: '#/components/schemas/Result' } },
    });
    const get = { responses: { 200: { description: 'OK', content } } };
    return {
      openapi: '3.0.3',
      info,
      components: { schemas: { Result } },
      paths: { '/items': { get } },
    };
  }

  // Model 5.7.2 with fresh public metadata and a serial-only response hook.
  function legacy(key: string, serial: number): express.RequestHandler[] {
    const doc = contract(key);
    const schema = doc.paths['/items'].get;
    const validator = new ResponseValidator(
      doc,
      { formats: {}, strict: false },
      {},
      serial,
    );
    return [
      (req: OpenApiRequest, _res, next) => {
        req.openapi = {
          openApiRoute: '/items',
          expressRoute: '/items',
          pathParams: {},
          serial,
          schema,
          _responseSchema: schema,
        } as OpenApiRequest['openapi'];
        next();
      },
      validator.validate(),
    ];
  }

  function current(key: string) {
    const apiSpec = contract(key);
    const spec = new OpenApiSpecLoader({
      apiDoc: apiSpec,
      validateApiSpec: true,
    })
      .load()
      .then((spec) => ({ ...spec, serial: 1 }));
    return new OpenApiValidator({
      apiSpec,
      validateResponses: true,
    }).installMiddleware(spec);
  }

  for (const first of [true, false]) {
    for (const serial of [1, 2]) {
      it(`honors the last match (legacy first: ${first}, legacy serial: ${serial})`, async () => {
        const app = express();
        app.use(first ? legacy('a', serial) : current('a'));
        app.use(first ? current('b') : legacy('b', serial));
        app.get('/items', (req, res) => {
          res.json({ data: req.get('bad') ? {} : { b: true } });
        });
        app.use(errors);
        await request(app)
          .get('/items')
          .expect(200, { data: { b: true } });
        await request(app)
          .get('/items')
          .set('bad', '1')
          .expect(500, /required property 'b'/);
      });
    }
  }

  for (const first of [true, false]) {
    it(`ignores a legacy hook installed without a match (legacy first: ${first})`, async () => {
      const app = express();
      // An ignored 5.7.2 spec still installs its serial-only JSON hook.
      const [, hook] = legacy('a', 1);
      if (first) app.use(hook);
      app.use(current('b'));
      if (!first) app.use(hook);
      app.get('/items', (req, res) => {
        res.json({ data: req.get('bad') ? {} : { b: true } });
      });
      app.use(errors);
      await request(app)
        .get('/items')
        .expect(200, { data: { b: true } });
      await request(app)
        .get('/items')
        .set('bad', '1')
        .expect(500, /required property 'b'/);
    });
  }

  for (const options of [
    { ignorePaths: /other/ },
    { ignoreUndocumented: true },
  ]) {
    it(`preserves empty 204 for ignored null under ${Object.keys(options)[0]}`, async () => {
      const app = express();
      app.use(
        middleware({
          apiSpec: contract('a'),
          validateResponses: true,
          ...options,
        }),
      );
      app.get('/other', (_req, res) => {
        res.json(null);
      });
      await request(app).get('/other').expect(204, '');
    });
  }

  for (const missing of [false, true]) {
    it(`replays fresh ${missing ? 'missing reference' : 'syntax'} errors`, () => {
      const ajv = new Ajv();
      const cache = new Map();
      let builds = 0;
      const run = () =>
        compileOnce(cache, 'one', () => {
          builds++;
          return ajv.compile(
            missing ? { $ref: 'missing#/x' } : { type: 'string', pattern: '[' },
          );
        });
      let previous: Error;
      for (let i = 0; i < 3; i++) {
        assert.throws(run, (err: Error) => {
          assert.notEqual(err, previous);
          previous = err;
          if (missing) {
            assert(err instanceof MissingRefError);
            assert.equal(err.missingRef, 'missing#/x');
            assert.equal(err.missingSchema, 'missing');
            Object.assign(err, { missingRef: 'changed' });
          } else {
            assert(err instanceof SyntaxError);
            assert.match(err.message, /regular expression/);
          }
          err.message = 'changed';
          return true;
        });
      }
      assert.equal(builds, 1);
    });
  }
  for (const sibling of [{ description: 'Count' }, { minimum: 2 }]) {
    it(`deserializes the body after a parameter with ${Object.keys(sibling)[0]}`, async () => {
      const post = {
        parameters: [
          {
            name: 'q',
            in: 'query',
            schema: { $ref: '#/components/schemas/Q', ...sibling },
          },
        ],
        requestBody: {
          content: json({
            type: 'object',
            properties: { d: { type: 'string', format: 'date' } },
          }),
        },
        responses: { 200: { description: 'OK' } },
      };
      const apiSpec = {
        openapi: '3.1.0',
        info,
        components: { schemas: { Q: { type: 'integer' } } },
        paths: { '/items': { post } },
      };
      const app = express();
      app.use(
        express.json(),
        middleware({
          apiSpec: apiSpec as OpenAPIV3.DocumentV3,
          serDes: [{ format: 'date', deserialize: (s: string) => new Date(s) }],
        }),
      );
      app.post('/items', (req, res) => {
        res.json({ q: req.query.q, date: req.body.d instanceof Date });
      });
      app.use(errors);
      for (let i = 0; i < 2; i++)
        await request(app)
          .post('/items?q=7')
          .send({ d: '2025-01-01' })
          .expect(200, { q: 7, date: true });
    });
  }

  it('ignores repeated $id data in 3.0 examples on unused responses', async () => {
    const response = () => ({
      description: 'OK',
      content: {
        'application/json': {
          schema: { type: 'object' },
          example: { $id: 'https://example.org/schema' },
        },
      },
    });
    const apiSpec = {
      openapi: '3.0.3',
      info,
      components: { responses: { A: response(), B: response() } },
      paths: {
        '/items': { get: { responses: { 200: { description: 'OK' } } } },
      },
    };
    const app = express();
    app.use(middleware({ apiSpec: apiSpec as OpenAPIV3.DocumentV3 }));
    app.get('/items', (_req, res) => {
      res.json({});
    });
    app.use(errors);
    for (let i = 0; i < 2; i++)
      await request(app).get('/items').expect(200, {});
  });
  it('resolves local anchors inside path and media type dictionaries', async () => {
    const source = {
      responses: {
        200: {
          description: 'OK',
          content: json({ $anchor: 'amount', type: 'integer', minimum: 2 }),
        },
      },
    };
    const get = {
      parameters: [{ name: 'q', in: 'query', schema: { $ref: '#amount' } }],
      responses: { 200: { description: 'OK' } },
    };
    const apiSpec = {
      openapi: '3.1.0',
      info,
      paths: { '/source': { get: source }, '/items': { get } },
    };
    const app = express();
    app.use(middleware({ apiSpec: apiSpec as OpenAPIV3.DocumentV3 }));
    app.get('/items', (req, res) => {
      res.json(req.query);
    });
    app.use(errors);
    await request(app).get('/items?q=3').expect(200, { q: 3 });
    await request(app)
      .get('/items?q=1')
      .expect(400, /must be >= 2/);
  });

  it('keeps 3.1 header examples out of the response schema index', async () => {
    const header = () => ({
      schema: { type: 'object' },
      example: { $id: 'test' },
    });
    const get = {
      responses: {
        200: { description: 'OK', headers: { A: header(), B: header() } },
      },
    };
    const apiSpec = { openapi: '3.1.0', info, paths: { '/items': { get } } };
    const app = express();
    app.use(
      middleware({
        apiSpec: apiSpec as OpenAPIV3.DocumentV3,
        validateRequests: false,
        validateResponses: true,
      }),
    );
    app.get('/items', (_req, res) => {
      res.end();
    });
    app.use(errors);
    await request(app).get('/items').expect(200);
  });

  for (const name of ['x-auth', 'examples', 'example']) {
    it(`indexes a schema anchor under a parameter named ${name}`, async () => {
      const parameter = {
        name: 'n',
        in: 'query',
        schema: { $anchor: 'amount', type: 'integer', minimum: 2 },
      };
      const get = {
        parameters: [{ name: 'q', in: 'query', schema: { $ref: '#amount' } }],
        responses: { 200: { description: 'OK' } },
      };
      const apiSpec = {
        openapi: '3.1.0',
        info,
        components: { parameters: { [name]: parameter } },
        paths: { '/items': { get } },
      };
      const app = express();
      app.use(middleware({ apiSpec: apiSpec as OpenAPIV3.DocumentV3 }));
      app.get('/items', (req, res) => {
        res.json(req.query);
      });
      app.use(errors);
      await request(app).get('/items?q=3').expect(200, { q: 3 });
      await request(app)
        .get('/items?q=1')
        .expect(400, /must be >= 2/);
    });
  }
});
