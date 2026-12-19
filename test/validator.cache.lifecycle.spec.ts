import { strict as assert } from 'node:assert';
import * as express from 'express';
import * as request from 'supertest';
import { middleware } from '../src';
import { OpenApiSpecLoader } from '../src/framework/openapi.spec.loader';
import { OpenApiRequest, OpenAPIV3 } from '../src/framework/types';
import { OpenApiValidator } from '../src/openapi.validator';
import { RequestValidator } from '../src/middlewares/openapi.request.validator';
import { ResponseValidator } from '../src/middlewares/openapi.response.validator';

const info = { title: 'Cache tests', version: '1' };
const errors: express.ErrorRequestHandler = (err, _req, res, _next) => {
  res.status(err.status || 500).json({ message: err.message });
};

describe('local parameter references', () => {
  for (const openapi of ['3.0.3', '3.1.0'] as const) {
    for (const warm of [false, true]) {
      it(`validates nested references on a ${warm ? 'warm' : 'cold'} ${openapi} app`, async () => {
        const app = express();
        const responses = { 200: { description: 'OK' } };
        const apiSpec = {
          ...(openapi === '3.0.3'
            ? { openapi, info }
            : { openapi, info: { ...info, summary: 'Tests' }, webhooks: {} }),
          components: {
            schemas: {
              Thing: {
                type: 'object' as const,
                properties: {
                  qty: { type: 'integer' as const, minimum: 2, default: 4 },
                },
              },
            },
          },
          paths: {
            '/other': { get: { responses } },
            '/test': {
              get: {
                responses,
                parameters: [
                  {
                    in: 'query' as const,
                    name: 'q',
                    schema: {
                      $ref: '#/components/schemas/Thing/properties/qty',
                    },
                  },
                ],
              },
            },
          },
        };
        app.use(middleware({ apiSpec }));
        app.get(['/other', '/test'], (req, res) => {
          res.json(req.query);
        });
        app.use(errors);
        const client = request(app);
        if (warm) await client.get('/other').expect(200);
        await client.get('/test?q=1').expect(400, /must be >= 2/);
        await client.get('/test?q=3').expect(200, { q: 3 });
        await client.get('/test').expect(200, { q: 4 });
        await client.get('/test?q=1').expect(400);
      });
    }
  }
});

const json = 'application/json';
function users(version: number, path = '/users'): OpenAPIV3.DocumentV3 {
  const content = { [json]: { schema: { $ref: '#/components/schemas/User' } } };
  return {
    openapi: '3.0.3',
    info,
    components: {
      schemas: {
        User: {
          type: 'object',
          required: ['id'],
          properties: {
            id: { type: version === 1 ? 'integer' : 'string' },
          },
        },
      },
    },
    paths: {
      [path]: {
        post: {
          requestBody: { required: true, content },
          responses: { 200: { description: 'OK', content } },
        },
      },
    },
  };
}

// Two independently installed copies can both issue serial 1.
function sameSerial(
  version: number,
  mounted: boolean,
  validateRequests: boolean,
) {
  const apiSpec = users(version);
  const validator = new OpenApiValidator({
    apiSpec,
    useRequestUrl: mounted,
    ignoreUndocumented: true,
    validateRequests,
    validateResponses: true,
  });
  const spec = new OpenApiSpecLoader({ apiDoc: apiSpec, validateApiSpec: true })
    .load()
    .then((spec) => ({ ...spec, serial: 1 }));
  return validator.installMiddleware(spec);
}

describe('versioned request and response validators', () => {
  for (const mountedFirst of [true, false]) {
    for (const validateRequests of [true, false]) {
      it(`isolates equal serials (mounted first: ${mountedFirst}, requests: ${validateRequests})`, async () => {
        const app = express();
        app.use(express.json());
        app.use('/v1', sameSerial(1, true, validateRequests));
        app.use(sameSerial(2, false, validateRequests));
        app.post(['/v1/users', '/users'], (req, res) => {
          res.json(req.body);
        });
        app.use(errors);
        const client = request(app);
        const first = () =>
          client.post('/v1/users').send({ id: 1 }).expect(200, { id: 1 });
        const second = () =>
          client.post('/users').send({ id: 'two' }).expect(200, { id: 'two' });
        if (mountedFirst) await first();
        else await second();
        const error = validateRequests ? 400 : 500;
        await client.post('/users').send({ id: 1 }).expect(error);
        await client.post('/v1/users').send({ id: 'two' }).expect(error);
        await Promise.all([first(), second()]);
      });
    }
  }
  it('keeps /v1/users and /v2/users independent during concurrent traffic', async () => {
    const app = express();
    app.use(express.json());
    for (const v of [1, 2]) {
      app.use(
        '/v' + v,
        middleware({
          apiSpec: users(v),
          useRequestUrl: true,
          validateResponses: true,
        }),
      );
    }
    app.post(['/v1/users', '/v2/users'], (req, res) => {
      setImmediate(() =>
        res.json(req.get('x-invalid') ? { id: false } : req.body),
      );
    });
    app.use(errors);
    const client = request(app);
    await Promise.all(
      [1, 2].flatMap((v) => {
        const url = '/v' + v + '/users';
        const valid = { id: v === 1 ? 1 : 'two' };
        return [
          client.post(url).send(valid).expect(200, valid),
          client
            .post(url)
            .send({ id: v === 1 ? 'two' : 1 })
            .expect(400),
          client.post(url).set('x-invalid', 'yes').send(valid).expect(500),
        ];
      }),
    );
  });
});

describe('failed compilation', () => {
  it('does not retain wrapper schemas on request or partial response failures', () => {
    const tuple = { type: 'array', prefixItems: [{ type: 'integer' }] };
    const invalid = { [json]: { schema: tuple } };
    const operation = {
      requestBody: { content: invalid },
      responses: {
        200: {
          description: 'OK',
          content: { [json]: { schema: { type: 'object' } } },
        },
        404: { description: 'Missing', content: invalid },
      },
    } as unknown as OpenAPIV3.OperationObject;
    const doc: OpenAPIV3.DocumentV3_1 = {
      openapi: '3.1.0',
      info: { ...info, summary: 'Tests' },
      components: {},
      webhooks: {},
      paths: { '/users': { post: operation } },
    };
    const req = {
      method: 'POST',
      headers: { 'content-type': json },
      openapi: { expressRoute: '/users', schema: operation },
    } as OpenApiRequest;
    const options = { strict: false, strictTuples: true, formats: {} };
    const requests = new RequestValidator(doc, options);
    const responses = new ResponseValidator(doc, options);
    const sizes = () =>
      [requests['ajv'], requests['ajvBody'], responses['ajvBody']].map(
        (ajv) => ajv['_cache'].size,
      );
    // removeSchema clears _cache but Ajv also keeps generated code references.
    const scopes = () =>
      [requests['ajv'], requests['ajvBody'], responses['ajvBody']].map(
        (ajv) => ajv['scope'].get().schema.length,
      );
    const initial = sizes();
    let afterFirst: number[];
    for (let i = 0; i < 5; i++) {
      assert.throws(
        () => requests.validate(req, null, () => {}),
        /prefixItems/,
      );
      assert.throws(
        () => responses._getOrBuildValidator(req, operation.responses),
        /prefixItems/,
      );
      assert.deepEqual(sizes(), initial);
      if (i === 0) afterFirst = scopes();
      else assert.deepEqual(scopes(), afterFirst);
    }
  });
});
