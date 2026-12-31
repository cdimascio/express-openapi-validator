import { strict as assert } from 'node:assert';
import * as express from 'express';
import * as request from 'supertest';
import { middleware } from '../../src';
import { compileWrapper, createValidationAjv } from '../../src/framework/ajv';
import { dateTime } from '../../src/framework/base.serdes';
import { OpenAPIV3, SerDes } from '../../src/framework/types';
import { SchemaPreprocessor } from '../../src/middlewares/parsers/schema.preprocessor';

const iso = '2026-04-06T23:07:24.515Z';
const field = (type = ['string', 'null']) => ({ type, format: 'custom' });

function validator(
  schema: object,
  codec: SerDes,
  direction: 'request' | 'response' = 'response',
  coerceTypes: boolean | 'array' = false,
) {
  const doc = {
    openapi: '3.1.0',
    info: { title: 'SerDes', summary: 'SerDes', version: '1' },
    paths: {},
    webhooks: {},
    components: { schemas: { Value: schema } },
  } as OpenAPIV3.DocumentV3_1;
  const options = {
    strict: false,
    formats: {},
    serDesMap: { [codec.format]: codec },
    coerceTypes,
  };
  const { apiDoc, apiDocRes } = new SchemaPreprocessor(
    doc,
    options,
    {},
  ).preProcess();
  const spec = direction === 'response' ? apiDocRes : apiDoc;
  const ajv = createValidationAjv(spec, options, direction);
  const validate = compileWrapper(
    ajv,
    {
      type: 'object',
      properties: {
        [direction]: {
          type: 'object',
          properties: { value: { $ref: '#/components/schemas/Value' } },
        },
      },
    },
    spec,
  );
  return (body: object) => validate({ [direction]: body });
}

describe('OpenAPI 3.1 string type arrays with SerDes', () => {
  // Adapted from @Pijukatel's reproduction in #1201.
  it('serializes Dates inside a nullable array and preserves nulls', () => {
    const validate = validator(
      {
        type: ['array', 'null'],
        items: {
          type: 'object',
          properties: {
            createdAt: { type: ['string', 'null'], format: 'date-time' },
          },
        },
      },
      dateTime.serializer,
    );
    const data = { value: [{ createdAt: null }, { createdAt: new Date(iso) }] };
    assert.equal(validate(data), true);
    assert.deepEqual(data.value, [{ createdAt: null }, { createdAt: iso }]);
    assert.equal(validate({ value: null }), true);
  });

  it('only calls a custom serializer for non-wire values', () => {
    let calls = 0;
    const validate = validator(field(['null', 'string']), {
      format: 'custom',
      serialize: (value: Date) => {
        calls++;
        return value.toISOString();
      },
    });
    assert.equal(validate({ value: null }), true);
    assert.equal(validate({ value: iso }), true);
    assert.equal(calls, 0);
    assert.equal(validate({ value: new Date(NaN) }), false);
    const data = { value: new Date(iso) };
    assert.equal(validate(data), true);
    assert.equal(calls, 2);
    assert.deepEqual(data, { value: iso });
  });

  it('enforces singleton string types and constraints on serialized values', () => {
    const validate = validator(
      { ...field(['string']), pattern: '^A' },
      {
        format: 'custom',
        serialize: String,
      },
    );
    assert.equal(validate({ value: null }), false);
    assert.equal(validate({ value: 42 }), false);
    assert.equal(validate({ value: ['A'] }), true);
  });

  it('checks the serialized result and keeps null subject to enum', () => {
    const validate = validator(
      { ...field(), enum: ['42'] },
      {
        format: 'custom',
        serialize: String,
      },
    );
    assert.equal(validate({ value: null }), false);
    assert.equal(validate({ value: 42 }), true);
    assert.equal(validate({ value: 43 }), false);
  });

  it('retains response coercion before applying string constraints', () => {
    const validate = validator(
      field(),
      {
        format: 'custom',
        serialize: (d: Date) => d.toISOString(),
      },
      'response',
      'array',
    );
    for (const value of [42, [42]]) {
      const data = { value };
      assert.equal(validate(data), true);
      assert.deepEqual(data, { value: '42' });
    }
  });

  it('retains request coercion with a serializer-only codec', () => {
    const validate = validator(
      field(),
      { format: 'custom', serialize: String },
      'request',
      true,
    );
    const data = { value: 42 };
    assert.equal(validate(data), true);
    assert.deepEqual(data, { value: '42' });
  });

  it('keeps request strings and nulls unchanged with a deserializer configured', () => {
    const validate = validator(
      { type: ['null', 'string'], format: 'date-time' },
      dateTime.deserializer,
      'request',
    );
    const data = { value: iso };
    assert.equal(validate(data), true);
    assert.deepEqual(data, { value: iso });
    const empty = { value: null };
    assert.equal(validate(empty), true);
    assert.equal(empty.value, null);
    assert.equal(validate({ value: 42 }), false);
  });

  for (const keyword of ['oneOf', 'anyOf']) {
    it('keeps failed ' + keyword + ' branches from rewriting integers', () => {
      const validate = validator(
        {
          [keyword]: [{ ...field(), pattern: '^A' }, { type: 'integer' }],
        },
        { format: 'custom', serialize: String },
      );
      const data = { value: 42 };
      assert.equal(validate(data), true);
      assert.equal(data.value, 42);
    });
  }

  it('leaves mixed type unions alone', () => {
    const validate = validator(field(['string', 'integer', 'null']), {
      format: 'custom',
      serialize: String,
    });
    const data = { value: 42 };
    assert.equal(validate(data), true);
    assert.equal(data.value, 42);
  });
});

describe('OpenAPI 3.1 SerDes through Express', () => {
  const date = { type: ['string', 'null'], format: 'date-time' };

  function client(schema: object, body: object = { internal: 42 }) {
    const content = { 'application/json': { schema } };
    const apiSpec = {
      openapi: '3.1.0',
      info: { title: 'SerDes', version: '1' },
      paths: {
        '/value': {
          post: {
            requestBody: { required: true, content },
            responses: {
              200: {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      required: ['kind'],
                      properties: { kind: { type: 'string' } },
                    },
                  },
                },
              },
            },
          },
          get: { responses: { 200: { description: 'OK', content } } },
        },
      },
    };
    const app = express();
    app.use(express.json());
    app.use(
      middleware({
        apiSpec: apiSpec as OpenAPIV3.DocumentV3,
        serDes: [dateTime, { format: 'custom', serialize: () => 'wire' }],
        validateResponses: true,
      }),
    );
    app.post('/value', (req, res) => {
      res.json({ kind: typeof req.body.v });
    });
    app.get('/value', (_req, res) => {
      res.json(body);
    });
    app.use(((err, _req, res, _next) => {
      res.status(err.status || 500).json({ message: err.message });
    }) as express.ErrorRequestHandler);
    return request(app);
  }

  it('rejects an object when only its serialized replacement would satisfy the root schema', async () => {
    const result = await client({ ...field(), enum: ['wire'] })
      .get('/value')
      .expect(500);
    assert.match(result.body.message, /must be string/);
    assert.equal(result.body.internal, undefined);
  });

  it('sends the serialized nested value and rejects ignored writes', async () => {
    const schema = { type: 'object', properties: { v: field() } };
    const internal = { internal: 42 };
    await client(schema, { v: internal })
      .get('/value')
      .expect(200, { v: 'wire' });
    await client(schema, Object.freeze({ v: internal }))
      .get('/value')
      .expect(500);
    await client(schema, {
      get v() {
        return internal;
      },
      set v(_value) {
        /* intentionally ignored */
      },
    })
      .get('/value')
      .expect(500);
  });

  for (const keyword of ['oneOf', 'anyOf', 'allOf']) {
    it(
      'validates the original request string throughout ' + keyword,
      async () => {
        const schema = {
          [keyword]: [
            {
              type: 'object',
              properties: {
                v: date,
                tag: { const: keyword === 'allOf' ? 'ok' : 'other' },
              },
            },
            {
              type: 'object',
              properties: { v: { type: 'string' }, tag: { const: 'ok' } },
            },
          ],
        };
        await client(schema)
          .post('/value')
          .send({ v: iso, tag: 'ok' })
          .expect(200, { kind: 'string' });
      },
    );
  }

  it('rejects duplicate date strings in requests with uniqueItems', async () => {
    const result = await client({
      type: 'array',
      items: date,
      uniqueItems: true,
    })
      .post('/value')
      .send([iso, iso])
      .expect(400);
    assert.match(result.body.message, /duplicate items/);
  });
});
