import { strict as assert } from 'node:assert';
import * as express from 'express';
import * as supertest from 'supertest';
import { middleware } from '../src';
import { OpenAPIV3 } from '../src/framework/types';
import { SchemaPreprocessor } from '../src/middlewares/parsers/schema.preprocessor';

function prepare<T extends Record<string, unknown>>(
  openapi: string,
  schemas: T,
) {
  const doc = {
    openapi,
    info: { title: 'Composition', version: '1' },
    paths: {},
    components: { schemas },
  };
  const { apiDoc, apiDocRes } = new SchemaPreprocessor(
    doc as OpenAPIV3.DocumentV3,
    { strict: false, formats: {}, validateSchema: false, serDesMap: {} },
    {},
  ).preProcess();
  return {
    request: apiDoc.components.schemas as T,
    response: apiDocRes.components.schemas as T,
  };
}

function fields() {
  return {
    type: 'object',
    properties: {
      id: { type: 'string', readOnly: true },
      password: { type: 'string', writeOnly: true },
      name: { type: 'string' },
    },
  };
}

const required = () => ['id', 'password', 'name'];

function checkDirections(request, response) {
  assert.deepEqual(request.required, ['password', 'name']);
  assert.deepEqual(response.required, ['id', 'name']);
}

for (const version of ['3.0.3', '3.1.0']) {
  describe('schema composition ' + version, () => {
    it('limits nullable normalization to untyped 3.0 schemas', () => {
      const data = { nullable: true };
      const schemas = {
        Wrapper: {
          nullable: true,
          allOf: [{ type: 'object', nullable: false }],
          default: { ...data },
          'x-data': { ...data },
        },
        Typed: { type: 'string', nullable: true, enum: ['ok'] },
      };
      const expected = structuredClone(schemas);
      if (version === '3.0.3') delete expected.Wrapper.nullable;
      const { request, response } = prepare(version, schemas);
      assert.deepEqual(request, expected);
      assert.deepEqual(response, expected);
    });

    it('validates composed request and response bodies end to end', async () => {
      const content = {
        'application/json': { schema: { $ref: '#/components/schemas/User' } },
      };
      const apiSpec = {
        openapi: version,
        info: { title: 'Users', version: '1' },
        paths: {
          '/users': {
            post: {
              requestBody: { required: true, content },
              responses: { 200: { description: 'User', content } },
            },
          },
        },
        components: {
          schemas: {
            Fields: fields(),
            User: {
              type: 'object',
              required: required(),
              allOf: [
                { $ref: '#/components/schemas/Fields' },
                {
                  oneOf: [
                    { properties: { name: { enum: ['alice'] } } },
                    { properties: { name: { enum: ['bob'] } } },
                  ],
                },
              ],
            },
          },
        },
      };
      const app = express();
      app.use(
        express.json(),
        middleware({
          apiSpec: apiSpec as OpenAPIV3.DocumentV3,
          validateResponses: true,
        }),
      );
      app.post('/users', (req, res) => {
        const { name } = req.body;
        res.json(name === 'bob' ? { name } : { id: '1', name });
      });
      app.use(((err, req, res, next) => {
        res.status(err.status || 500).send(err.message);
      }) as express.ErrorRequestHandler);
      const client = supertest(app);
      const user = { name: 'alice', password: 'test' };
      await client
        .post('/users')
        .send(user)
        .expect(200, { id: '1', name: 'alice' });
      await client
        .post('/users')
        .send({ name: 'alice' })
        .expect(400, /password/);
      await client
        .post('/users')
        .send({ ...user, name: 'carl' })
        .expect(400, /oneOf/);
      await client
        .post('/users')
        .send({ ...user, name: 'bob' })
        .expect(500, /required property 'id'/);
    });

    it('keeps direct directional requirements separate', () => {
      const { request, response } = prepare(version, {
        A: { ...fields(), required: required() },
      });
      checkDirections(request.A, response.A);
    });

    it('processes every parent of a shared property schema', () => {
      const shared = fields().properties;
      const { request, response } = prepare(version, {
        A: { properties: shared, required: required() },
        B: { properties: shared, required: required() },
      });
      checkDirections(request.A, response.A);
      checkDirections(request.B, response.B);
    });

    it('keeps inherited flags local to the enclosing allOf', () => {
      const shared = { required: required() };
      const { request, response } = prepare(version, {
        Shared: shared,
        A: { allOf: [fields(), shared] },
        B: { allOf: [shared] },
      });
      checkDirections(request.A.allOf[1], response.A.allOf[1]);
      for (const doc of [request, response]) {
        assert.deepEqual(doc.Shared.required, required());
        assert.deepEqual(doc.B.allOf[0].required, required());
      }
    });

    it('honors dialect rules for siblings of a schema reference', () => {
      const { request, response } = prepare(version, {
        Base: { type: 'object' },
        A: {
          $ref: '#/components/schemas/Base',
          ...fields(),
          required: required(),
        },
      });
      if (version === '3.0.3') {
        assert.deepEqual(request.A, request.Base);
        assert.deepEqual(response.A, response.Base);
      } else {
        checkDirections(request.A, response.A);
        assert.equal(request.A.$ref, '#/components/schemas/Base');
      }
    });

    it('does not lift conditional annotations to the enclosing object', () => {
      for (const keyword of ['oneOf', 'anyOf']) {
        const { request, response } = prepare(version, {
          A: { required: required(), [keyword]: [fields(), {}] },
        });
        assert.deepEqual(request.A.required, required());
        assert.deepEqual(response.A.required, required());
      }
    });

    it('terminates recursive component references', () => {
      const { request, response } = prepare(version, {
        A: {
          ...fields(),
          required: required(),
          properties: {
            ...fields().properties,
            child: { $ref: '#/components/schemas/A' },
          },
        },
      });
      checkDirections(request.A, response.A);
    });

    it('bounds repeated lookups through a diamond of allOf references', () => {
      // Each layer doubles the paths to Base. Looking for an unmarked
      // required field must not read Base once per path.
      let reads = 0;
      const properties = fields().properties;
      const layers: Record<string, unknown> = {
        Base: {
          get properties() {
            reads++;
            return properties;
          },
        },
      };
      let target = 'Base';
      for (let i = 0; i < 12; i++) {
        const $ref = '#/components/schemas/' + target;
        target = 'Layer' + i;
        layers[target] = { allOf: [{ $ref }, { $ref }] };
      }
      const { request, response } = prepare(version, {
        ...layers,
        A: {
          required: required(),
          allOf: [{ $ref: '#/components/schemas/' + target }],
        },
      });
      checkDirections(request.A, response.A);
      assert.ok(reads < 64, `read Base.properties ${reads} times`);
    });

    for (const keyword of ['allOf', 'oneOf', 'anyOf']) {
      it('visits properties beside ' + keyword, () => {
        const { request, response } = prepare(version, {
          A: { ...fields(), required: required(), [keyword]: [{}] },
        });
        checkDirections(request.A, response.A);
      });
    }

    it('visits all schema siblings without walking arbitrary user data', () => {
      const marked = () => ({ type: 'string', example: 'sample' });
      const { request, response } = prepare(version, {
        A: {
          allOf: [marked()],
          oneOf: [marked()],
          anyOf: [marked()],
          properties: { nested: marked() },
          additionalProperties: marked(),
          'x-data': marked(),
          default: marked(),
        },
      });
      for (const { A } of [request, response]) {
        for (const child of [
          A.allOf[0],
          A.oneOf[0],
          A.anyOf[0],
          A.properties.nested,
          A.additionalProperties,
        ]) {
          assert.ok(!('example' in child));
        }
        assert.deepEqual(A['x-data'], marked());
        assert.deepEqual(A.default, marked());
      }
    });

    it('applies allOf annotations from a component to outer required (#883)', () => {
      const { request, response } = prepare(version, {
        Base: fields(),
        A: {
          required: required(),
          allOf: [{ $ref: '#/components/schemas/Base' }],
        },
      });
      checkDirections(request.A, response.A);
    });

    it('handles requirements split across inline allOf branches in either order', () => {
      for (const reverse of [true, false]) {
        const branches = [fields(), { required: required() }];
        const { request, response } = prepare(version, {
          A: { allOf: reverse ? branches.reverse() : branches },
        });
        const index = reverse ? 0 : 1;
        checkDirections(request.A.allOf[index], response.A.allOf[index]);
      }
    });
  });
}

describe('OpenAPI 3.1 schema locations', () => {
  it('resolves local allOf pointers against the nearest resource', () => {
    const { request, response } = prepare('3.1.0', {
      A: {
        $id: 'https://example.org/vehicle',
        $defs: { Fields: fields() },
        required: required(),
        allOf: [{ $ref: '#/$defs/Fields' }],
      },
    });
    checkDirections(request.A, response.A);
  });

  it('visits prefix items, schema dictionaries and boolean alternatives', () => {
    const object = () => ({ ...fields(), required: required() });
    const { request, response } = prepare('3.1.0', {
      A: {
        oneOf: [false, true],
        prefixItems: [object()],
        $defs: { Child: object() },
        patternProperties: { '^x': object() },
        unevaluatedProperties: object(),
      },
    });
    checkDirections(request.A.prefixItems[0], response.A.prefixItems[0]);
    checkDirections(request.A.$defs.Child, response.A.$defs.Child);
    checkDirections(
      request.A.patternProperties['^x'],
      response.A.patternProperties['^x'],
    );
    checkDirections(
      request.A.unevaluatedProperties,
      response.A.unevaluatedProperties,
    );
    assert.deepEqual(request.A.oneOf, [false, true]);
  });
});

for (const version of ['3.0.3', '3.1.0']) {
  describe('composition boundaries ' + version, () => {
    it('resolves annotations on the property schema without lifting alternative flags', () => {
      const { request, response } = prepare(version, {
        Id: { type: 'string', readOnly: true },
        Password: { type: 'string', writeOnly: true },
        A: {
          required: required(),
          properties: {
            id: { $ref: '#/components/schemas/Id' },
            password: { allOf: [{ $ref: '#/components/schemas/Password' }] },
            name: { anyOf: [{ $ref: '#/components/schemas/Id' }, {}] },
          },
        },
      });
      checkDirections(request.A, response.A);
    });

    for (const keyword of ['oneOf', 'anyOf']) {
      it('enforces allOf beside a discriminated ' + keyword, async () => {
        const schema = {
          type: 'object',
          allOf: [{ required: ['owner'] }],
          [keyword]: [
            { $ref: '#/components/schemas/Cat' },
            { $ref: '#/components/schemas/Dog' },
          ],
          discriminator: { propertyName: 'kind' },
        };
        const pet = (kind: string) => ({
          type: 'object',
          required: ['kind'],
          properties: { kind: { type: 'string', enum: [kind] } },
        });
        const apiSpec = {
          openapi: version,
          info: { title: 'Pets', version: '1' },
          components: { schemas: { Cat: pet('Cat'), Dog: pet('Dog') } },
          paths: {
            '/pets': {
              post: {
                requestBody: {
                  required: true,
                  content: { 'application/json': { schema } },
                },
                responses: { 204: { description: 'OK' } },
              },
            },
          },
        };
        const app = express();
        app.use(
          express.json(),
          middleware({ apiSpec: apiSpec as OpenAPIV3.DocumentV3 }),
        );
        app.post('/pets', (req, res) => {
          res.sendStatus(204);
        });
        app.use(((err, req, res, next) => {
          res.status(err.status || 500).send(err.message);
        }) as express.ErrorRequestHandler);
        const client = supertest(app);
        await client.post('/pets').send({ kind: 'Cat' }).expect(400, /owner/);
        await client
          .post('/pets')
          .send({ kind: 'Dog', owner: 'A' })
          .expect(204);
        await client
          .post('/pets')
          .send({ kind: 'Fish', owner: 'A' })
          .expect(400);
      });
    }
  });
}

describe('discriminator selection', () => {
  it('keeps parent constraints on every mapped alternative', () => {
    const schema = {
      type: 'object',
      required: ['owner'],
      properties: { owner: { type: 'string', minLength: 2 } },
      oneOf: [
        { $ref: '#/components/schemas/Cat' },
        { $ref: '#/components/schemas/Dog' },
      ],
      discriminator: {
        propertyName: 'kind',
        mapping: { puppy: '#/components/schemas/Dog' },
      },
    };
    const doc = {
      openapi: '3.0.3',
      info: { title: 'Pets', version: '1' },
      components: {
        schemas: {
          Cat: { type: 'object', required: ['age'] },
          Dog: { type: 'object', required: ['breed'] },
        },
      },
      paths: {
        '/pets': {
          post: {
            requestBody: { content: { 'application/json': { schema } } },
            responses: { 204: { description: 'OK' } },
          },
        },
      },
    };
    new SchemaPreprocessor(
      doc as OpenAPIV3.DocumentV3,
      {
        strict: false,
        formats: {},
        validateSchema: false,
        serDesMap: {},
      },
      {},
    ).preProcess();
    const { Cat, puppy } = schema['_discriminator'].validators;
    assert.equal(Cat({ age: 3 }), false);
    assert.equal(puppy({ breed: 'hound' }), false);
    assert.equal(puppy({ owner: 'a', breed: 'hound' }), false);
    assert.equal(puppy({ owner: 'ab', breed: 'hound' }), true);
    assert.equal(puppy({ owner: 'ab', age: 3 }), false);
  });
});

describe('directional projection boundaries', () => {
  it('does not inherit annotations beside a 3.0 Reference Object', () => {
    const { request } = prepare('3.0.3', {
      Id: { type: 'string' },
      User: {
        required: ['id'],
        allOf: [
          {
            properties: {
              id: { $ref: '#/components/schemas/Id', readOnly: true },
            },
          },
        ],
      },
    });
    assert.deepEqual(request.User.required, ['id']);
  });

  for (const version of ['3.0.3', '3.1.0']) {
    it(
      'recognizes property names resembling annotations inside not ' + version,
      () => {
        for (const name of ['default', 'example', 'examples']) {
          const { request, response } = prepare(version, {
            A: { allOf: [fields(), { required: required() }] },
            Negative: {
              not: {
                properties: {
                  [name]: { $ref: '#/components/schemas/A/allOf/1' },
                },
              },
            },
          });
          for (const doc of [request, response])
            assert.deepEqual(doc.A.allOf[1], { required: required() });
        }
      },
    );
  }

  it('keeps conditional defaults and losing branch coercions from changing data', async () => {
    const component = {
      type: 'object',
      allOf: [{}],
      required: ['id'],
      properties: {
        id: { type: 'string', readOnly: true },
        v: { type: 'integer' },
        kind: { enum: ['a'] },
      },
    };
    for (const schema of [
      {
        if: { $ref: '#/components/schemas/A' },
        then: { properties: { x: { type: 'number', default: 123 } } },
      },
      ...['#branch', 'https://example.org/branch'].map(($ref) => ({
        oneOf: [{ $ref }, { properties: { v: { type: 'string' } } }],
      })),
    ]) {
      const input = 'if' in schema ? {} : { v: '0042', kind: 'b' };
      const apiSpec = {
        openapi: '3.1.0',
        info: { title: 'Branches', version: '1' },
        components: {
          schemas: {
            A: component,
            B: { ...component, $anchor: 'branch' },
            C: { ...component, $id: 'https://example.org/branch' },
          },
        },
        paths: {
          '/test': {
            post: {
              requestBody: {
                required: true,
                content: { 'application/json': { schema } },
              },
              responses: { 200: { description: 'OK' } },
            },
          },
        },
      };
      const app = express();
      app.use(
        express.json(),
        middleware({
          apiSpec: apiSpec as OpenAPIV3.DocumentV3,
          validateRequests: { coerceTypes: true },
        }),
      );
      app.post('/test', (req, res) => {
        res.json(req.body);
      });
      await supertest(app).post('/test').send(input).expect(200, input);
    }
  });
});
