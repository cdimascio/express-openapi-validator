import { strict as assert } from 'node:assert';
import * as express from 'express';
import * as request from 'supertest';
import { middleware } from '../src';
import { OpenAPIV3, SerDes } from '../src/framework/types';

interface Fixture {
  schema?: object;
  schemas?: Record<string, object>;
  input?: object;
  response?: boolean;
  required?: boolean;
  opts?: boolean | object;
  serDes?: SerDes[];
  media?: string;
  send?: (req: request.Test) => request.Test;
  parameter?: object;
  query?: string;
  reply?: (body: any) => object;
}

const ref = (name) => ({ $ref: '#/components/schemas/' + name });
const string = { type: 'string' };
const literal = (value) => ({ ...string, enum: [value] });
const pet = (kind, key) => ({
  type: 'object',
  additionalProperties: false,
  required: ['kind'],
  properties: {
    kind: literal(kind),
    [key]: string,
    color: { ...string, default: kind },
  },
});
const Pet = {
  type: 'object',
  required: ['kind'],
  properties: { kind: string },
  oneOf: [ref('Cat'), ref('Dog')],
  discriminator: { propertyName: 'kind' },
};
const animals = { Cat: pet('Cat', 'meow'), Dog: pet('Dog', 'bark'), Pet };
async function run(
  openapi: string,
  {
    schemas = {},
    schema,
    input,
    response = false,
    required = true,
    opts = true,
    serDes,
    media = 'application/json',
    send,
    parameter,
    query = '',
    reply,
  }: Fixture,
) {
  const content = { [media]: { schema } };
  const op = {
    responses: { 200: { description: 'OK', ...(response && { content }) } },
    ...(parameter
      ? { parameters: [parameter] }
      : response
        ? {}
        : { requestBody: { required, content } }),
  };
  const apiSpec = structuredClone({
    openapi,
    info: { title: 'Compatibility', version: '1' },
    components: { schemas },
    paths: { '/probe': { post: op } },
  });
  const app = express();
  app.use(
    express.json(),
    express.raw({ type: 'application/octet-stream' }),
    middleware({
      apiSpec: apiSpec as OpenAPIV3.DocumentV3,
      validateRequests: response ? false : structuredClone(opts),
      validateResponses: response ? structuredClone(opts) : false,
      ...(serDes && { serDes }),
    }),
  );
  app.post('/probe', (req, res) => {
    res.json(
      parameter ? req.query : reply ? reply(req.body) : (req.body ?? 'missing'),
    );
  });
  app.use(((err, req, res, next) => {
    res.status(err.status || 500).json(err.message);
  }) as express.ErrorRequestHandler);
  const req = request(app).post('/probe' + query);
  const r = await (send ? send(req) : req.send(input));
  return [r.status, r.body];
}

for (const version of ['3.0.3', '3.1.0']) {
  describe('composition compatibility ' + version, () => {
    function test(
      label: string,
      fixture: Fixture,
      expected: number | [number, object],
    ) {
      it(label, async () => {
        const actual = await run(version, fixture);
        assert.deepEqual(
          Array.isArray(expected) ? actual : actual[0],
          expected,
        );
      });
    }
    const projected = {
      type: 'object',
      properties: { id: { ...string, readOnly: true } },
      required: ['id'],
      allOf: [{}],
    };
    const vendor = 'application/vnd.test+json';
    test(
      'rejects unread JSON even after all required fields are projected out',
      {
        schema: projected,
        media: vendor,
        send: (r) => r.type(vendor).send('{"id":"x"}'),
      },
      400,
    );
    test(
      'accepts a parsed empty object after projecting required fields',
      { schema: projected, input: {} },
      [200, {}],
    );
    test(
      'allows a required binary upload without a body parser',
      {
        schema: { ...string, format: 'binary' },
        media: 'image/png',
        send: (r) => r.type('image/png').send(Buffer.from('abc')),
      },
      200,
    );
    test(
      'allows a non-JSON stream consumed by the handler',
      {
        schema: string,
        media: 'text/plain',
        send: (r) => r.type('text/plain').send('hello'),
      },
      200,
    );
    for (const sendBody of [true, false]) {
      test(
        'optional vendor JSON, bytes present=' + sendBody,
        {
          required: false,
          schema: projected,
          media: vendor,
          send: (r) => (sendBody ? r.type(vendor).send('{}') : r.type(vendor)),
        },
        sendBody ? 400 : 200,
      );
    }
    for (const kind of ['Cat', 'Dog']) {
      test(
        'validates the ' + kind + ' default against parent requirements',
        {
          schema: { ...Pet, required: ['kind', 'color'] },
          schemas: animals,
          input: { kind },
        },
        [200, { kind, color: kind }],
      );
      test(
        'rejects a ' + kind + ' default forbidden by the parent',
        {
          schema: { ...Pet, maxProperties: 1 },
          schemas: animals,
          input: { kind },
        },
        400,
      );
      test(
        'retains ordinary validation for allOf beside a discriminator ' + kind,
        {
          schema: {
            ...Pet,
            allOf: [{ properties: { color: literal('red') } }],
          },
          schemas: animals,
          input: { kind },
        },
        [200, { kind }],
      );
    }
    for (const color of [
      string,
      { ...string, pattern: '^red' },
      { ...string, maxLength: 3 },
    ]) {
      test(
        'does not introduce a later parent default ' + JSON.stringify(color),
        {
          schema: {
            ...Pet,
            properties: {
              kind: string,
              color: { ...string, default: 'silver' },
            },
          },
          schemas: {
            ...animals,
            Dog: {
              ...animals.Dog,
              properties: { kind: literal('Dog'), color },
            },
          },
          input: { kind: 'Dog' },
        },
        [200, { kind: 'Dog' }],
      );
    }
    test(
      'keeps nested defaults inherited by the first tagged branch',
      {
        schema: {
          ...Pet,
          properties: {
            kind: string,
            color: {
              type: 'object',
              properties: { inner: { ...string, default: 'silver' } },
            },
          },
        },
        schemas: {
          ...animals,
          Cat: { type: 'object', properties: { kind: literal('Cat') } },
        },
        input: { kind: 'Cat', color: {} },
      },
      [200, { kind: 'Cat', color: { inner: 'silver' } }],
    );
    test(
      'deserializes a referenced parent property once',
      {
        schema: { ...Pet, properties: { kind: string, color: ref('Color') } },
        schemas: { ...animals, Color: { ...string, format: 'thing' } },
        input: { kind: 'Cat', color: 'red' },
        serDes: [{ format: 'thing', deserialize: (color) => ({ color }) }],
      },
      [200, { kind: 'Cat', color: { color: 'red' } }],
    );
    for (const keyword of ['oneOf', 'anyOf']) {
      test(
        'does not commit a rejected nested ' + keyword + ' conversion',
        {
          schema: Pet,
          schemas: {
            ...animals,
            Dog: {
              type: 'object',
              properties: {
                kind: literal('Dog'),
                color: {
                  [keyword]: [
                    {
                      type: 'object',
                      properties: {
                        v: { ...string, format: 'thing' },
                        name: literal('a'),
                      },
                    },
                    {
                      type: 'object',
                      properties: { v: string, name: literal('b') },
                    },
                  ],
                },
              },
            },
          },
          input: { kind: 'Dog', color: { name: 'b', v: '0042' } },
          serDes: [{ format: 'thing', deserialize: Number }],
        },
        400,
      );
    }
    const A = {
      allOf: [
        { type: 'object', properties: { id: { ...string, readOnly: true } } },
        { type: 'object', required: ['id'] },
      ],
    };
    const pointer = ref('A/allOf/1');
    test(
      'preserves independent pointers in not',
      {
        schema: { type: 'object', properties: { p: { not: pointer } } },
        schemas: { A },
        input: { p: {} },
      },
      [200, { p: {} }],
    );
    test(
      'preserves independent pointers in parameters',
      {
        parameter: {
          name: 'p',
          in: 'query',
          style: 'deepObject',
          explode: true,
          schema: pointer,
        },
        schemas: { A },
        query: '?p[x]=1',
      },
      400,
    );
    test(
      'rejects a required body left unparsed',
      {
        schema: {
          type: 'object',
          required: ['x'],
          properties: { x: { type: 'integer' } },
        },
        media: 'application/vnd.api+json',
        send: (r) => r.type('application/vnd.api+json').send('{"x":false}'),
      },
      400,
    );
    test(
      'preserves a compatible parent default',
      {
        schema: {
          ...Pet,
          required: ['kind', 'color'],
          properties: { kind: string, color: { ...string, default: 'silver' } },
        },
        schemas: {
          ...animals,
          Cat: {
            ...animals.Cat,
            properties: { ...animals.Cat.properties, color: string },
          },
        },
        input: { kind: 'Cat' },
      },
      [200, { kind: 'Cat', color: 'silver' }],
    );
    test(
      'checks the wire value before deserializing the selected branch',
      {
        schema: { ...Pet, properties: { kind: string, color: string } },
        schemas: {
          ...animals,
          Dog: {
            ...animals.Dog,
            properties: {
              ...animals.Dog.properties,
              color: { ...string, format: 'thing' },
            },
          },
        },
        serDes: [{ format: 'thing', deserialize: (color) => ({ color }) }],
        input: { kind: 'Dog', color: 'red' },
      },
      [200, { kind: 'Dog', color: { color: 'red' } }],
    );
    for (const response of [false, true]) {
      const flag = response ? 'writeOnly' : 'readOnly',
        side = response ? 'response' : 'request';
      const A = {
        allOf: [
          { type: 'object', properties: { id: { ...string, [flag]: true } } },
          { type: 'object', required: ['id'] },
        ],
      };
      test(
        side + ' inline annotation',
        { schema: ref('A'), schemas: { A }, input: {}, response },
        [200, {}],
      );
      test(
        side + ' independent pointer',
        {
          schema: { type: 'object', properties: { p: ref('A/allOf/1') } },
          schemas: { A },
          input: { p: {} },
          response,
        },
        response ? 500 : 400,
      );
      for (const keyword of ['oneOf', 'anyOf']) {
        const name = side + ' ' + keyword;
        const a = {
          type: 'object',
          allOf: [{}],
          required: ['kind', 'id'],
          additionalProperties: false,
          properties: { kind: literal('a'), id: { ...string, [flag]: true } },
        };
        const b = {
          type: 'object',
          required: ['kind'],
          additionalProperties: false,
          properties: { kind: literal('b'), x: string },
        };
        const input = { kind: 'b', x: '0042' };
        test(
          name + ' removal',
          {
            schema: { type: 'object', [keyword]: [a, b] },
            input,
            response,
            opts: { removeAdditional: true },
          },
          [200, input],
        );
        const coerce = {
          ...a,
          properties: { x: { type: 'integer' }, ...a.properties },
        };
        test(
          name + ' coercion',
          {
            schema: { type: 'object', [keyword]: [coerce, b] },
            input,
            response,
            opts: { coerceTypes: true },
          },
          [200, input],
        );
        for (const typed of [true, false]) {
          const value = response ? 42 : '0042';
          const alt = (kind, properties) => ({
            type: 'object',
            properties: { ...properties, kind: literal(kind) },
            required: ['kind', 'x'],
          });
          const union = (first, second) => ({
            type: 'object',
            allOf: [{}],
            [keyword]: [alt('a', { x: first }), alt('b', second)],
          });
          const fields = typed
            ? { x: { type: response ? 'number' : 'string' } }
            : {};
          const data = { x: value, kind: 'b' };
          test(
            name + ' custom conversion ' + typed,
            {
              schema: union({ ...string, format: 'code' }, fields),
              serDes: [
                { format: 'code', deserialize: Number, serialize: String },
              ],
              input: data,
              response,
            },
            [200, data],
          );
          if (response) {
            const x = '2024-03-18T04:32:15.000Z';
            test(
              name + ' built-in date ' + typed,
              {
                schema: union(
                  { ...string, format: 'date' },
                  typed ? { x: ref('Instant') } : {},
                ),
                schemas: { Instant: { ...string, format: 'date-time' } },
                input: { kind: 'b', x },
                response,
                reply: (body) => ({ ...body, x: new Date(body.x) }),
              },
              [200, { kind: 'b', x }],
            );
          }
        }
      }
    }
    const schema = {
      ...Pet,
      properties: { kind: string, color: { ...string, default: 'silver' } },
    };
    const dog = {
      ...animals.Dog,
      properties: {
        ...animals.Dog.properties,
        color: { ...string, enum: ['red', 'black'] },
      },
    };
    test(
      'parent default conflicts with selected enum',
      {
        schema,
        schemas: { Cat: animals.Cat, Dog: dog },
        input: { kind: 'Dog' },
      },
      [200, { kind: 'Dog' }],
    );
    test(
      'mixed discriminator removal',
      {
        schema: {
          ...Pet,
          anyOf: [{ required: ['bark'] }, { required: ['meow'] }],
        },
        schemas: { Cat: animals.Cat, Dog: animals.Dog },
        input: { kind: 'Dog', bark: 'ok' },
        opts: { removeAdditional: 'failing' },
      },
      [200, { kind: 'Dog', bark: 'ok', color: 'Dog' }],
    );
    test(
      'parent required on second alternative',
      {
        schema: { ...Pet, required: ['kind', 'owner'] },
        schemas: { Cat: animals.Cat, Dog: animals.Dog },
        input: { kind: 'Dog' },
      },
      400,
    );
    test(
      'closed parent',
      {
        schema: { ...Pet, additionalProperties: false },
        schemas: { Cat: animals.Cat, Dog: dog },
        input: { kind: 'Dog', bark: 'allowed by dog only' },
      },
      400,
    );
    test(
      'annotated required body with no content',
      {
        schema: {
          type: 'object',
          properties: { id: { ...string, readOnly: true } },
          required: ['id'],
          allOf: [{}],
        },
        media: 'application/vnd.test+json',
        send: (r) => r.set('Content-Type', 'application/vnd.test+json'),
      },
      400,
    );
    if (version !== '3.1.0') return;
    for (const alias of [
      ref('Pet'),
      { ...ref('Pet'), description: 'pet' },
      { ...ref('Pet'), minProperties: 1 },
    ]) {
      test(
        'preserves dispatch behavior through component alias ' +
          JSON.stringify(alias),
        {
          schema: ref('Alias'),
          schemas: { ...animals, Alias: alias },
          input: { kind: 'Dog' },
        },
        [
          200,
          Object.keys(alias).length === 1
            ? { kind: 'Dog', color: 'Dog' }
            : { kind: 'Dog' },
        ],
      );
    }
    for (const schema of [Pet, ref('Pet')]) {
      test(
        'preserves evaluated branch properties ' + (schema['$ref'] ?? 'inline'),
        {
          schema: { ...schema, unevaluatedProperties: false },
          schemas: animals,
          input: { kind: 'Dog', bark: 'yes' },
        },
        [200, { kind: 'Dog', bark: 'yes', color: 'Dog' }],
      );
    }
    test(
      'preserves multipart decoding beside sibling properties',
      {
        schema: { ...ref('Form'), properties: { extra: string } },
        schemas: {
          Form: { type: 'object', properties: { data: { type: 'object' } } },
        },
        media: 'multipart/form-data',
        send: (r) => r.field('data', '{"name":"abc"}'),
      },
      [200, { data: { name: 'abc' } }],
    );
    test(
      'an outer binary format does not bypass object constraints',
      {
        schema: { ...ref('Form'), format: 'binary' },
        schemas: { Form: { type: 'object', required: ['id'] } },
        input: {},
      },
      400,
    );

    test(
      'preserves independent pointers in contains',
      {
        schema: {
          type: 'object',
          properties: { p: { type: 'array', contains: pointer } },
        },
        schemas: { A },
        input: { p: [{}] },
      },
      400,
    );
    test(
      'keeps referenced limits on content parameters',
      {
        parameter: {
          name: 'q',
          in: 'query',
          content: {
            'application/json': { schema: { ...ref('N'), minimum: 1 } },
          },
        },
        schemas: { N: { type: 'integer', minimum: 5 } },
        query: '?q=2',
      },
      400,
    );
    for (const keyword of ['oneOf', 'anyOf']) {
      const { oneOf, ...parent } = Pet;
      test(
        'preserves ' + keyword + ' dispatch through a constrained reference',
        {
          schema: { ...ref('Pet'), minProperties: 1 },
          schemas: { ...animals, Pet: { ...parent, [keyword]: oneOf } },
          input: { kind: 'Cat', meow: 'ok' },
          opts: { removeAdditional: 'failing' },
        },
        [200, { kind: 'Cat', meow: 'ok', color: 'Cat' }],
      );
    }
    const described = (key) => ({ ...ref(key), description: 'metadata' });
    for (const extra of [false, true]) {
      const alias = extra ? described : ref;
      for (const removeAdditional of [false, 'failing']) {
        const input = { kind: 'Cat', meow: 'ok' };
        test(
          'discriminator metadata=' + extra + ' removal=' + removeAdditional,
          {
            schemas: animals,
            schema: alias('Pet'),
            input,
            opts: { removeAdditional },
          },
          [200, { ...input, color: 'Cat' }],
        );
      }
      test(
        'multipart metadata=' + extra,
        {
          schema: alias('Form'),
          schemas: {
            Form: {
              type: 'object',
              required: ['data'],
              properties: {
                data: { type: 'object', properties: { name: string } },
              },
            },
          },
          media: 'multipart/form-data',
          send: (r) => r.field('data', '{"name":"abc"}'),
        },
        [200, { data: { name: 'abc' } }],
      );
      test(
        'binary metadata=' + extra,
        {
          schema: alias('File'),
          schemas: { File: { ...string, format: 'binary' } },
          media: 'application/octet-stream',
          send: (r) =>
            r.type('application/octet-stream').send(Buffer.from('abc')),
        },
        [200, { type: 'Buffer', data: [97, 98, 99] }],
      );
      const media = 'application/vnd.test+json';
      test(
        'absent required body metadata=' + extra,
        {
          schema: alias('Payload'),
          schemas: {
            Payload: {
              type: 'object',
              required: ['name'],
              properties: { name: string },
            },
          },
          media,
          send: (r) => r.set('Content-Type', media),
        },
        400,
      );
    }
    const parameter = {
      name: 'q',
      in: 'query',
      style: 'form',
      explode: false,
      schema: ref('Q'),
    };
    const ints = {
      Base: { type: 'integer', default: 3 },
      Q: { ...ref('Base'), minimum: 1 },
    };
    test('integer default', { parameter, schemas: ints }, [200, { q: 3 }]);
    test('integer minimum', { parameter, schemas: ints, query: '?q=0' }, 400);
    test(
      'array decoding',
      {
        parameter,
        schemas: {
          Base: { type: 'array', items: string },
          Q: { ...ref('Base'), maxItems: 2 },
        },
        query: '?q=a,b',
      },
      [200, { q: ['a', 'b'] }],
    );
    test(
      'object decoding',
      {
        parameter,
        schemas: {
          Base: { type: 'object', properties: { first: { type: 'integer' } } },
          Q: { ...ref('Base'), maxProperties: 2 },
        },
        query: '?q=first,5',
      },
      [200, { q: { first: 5 } }],
    );
    test(
      'ref sibling required',
      {
        schema: { ...ref('Base'), required: ['id'] },
        schemas: { Base: { type: 'object' } },
        input: {},
      },
      400,
    );
  });
}

describe('OpenAPI 3.0 nullable without a local type', () => {
  it('leaves unrelated routes and the caller’s document intact', async () => {
    const apiSpec = {
      openapi: '3.0.3',
      info: { title: 'Nullable', version: '1' },
      components: {
        schemas: {
          Value: {
            nullable: true,
            allOf: [{ type: 'object' }],
            example: { nullable: false },
          },
        },
      },
      paths: {
        '/health': { get: { responses: { 200: { description: 'OK' } } } },
      },
    };
    const original = structuredClone(apiSpec);
    const app = express();
    app.use(
      middleware({
        apiSpec: apiSpec as OpenAPIV3.DocumentV3,
        validateResponses: true,
      }),
    );
    app.get('/health', (req, res) => {
      res.end();
    });
    await request(app).get('/health').expect(200);
    assert.deepEqual(apiSpec, original);
  });

  for (const response of [false, true]) {
    const direction = response ? 'response' : 'request';
    for (const nullable of [true, false]) {
      for (const keyword of ['oneOf', 'anyOf', 'allOf', 'enum']) {
        it(`${direction} retains ${keyword} constraints with nullable: ${nullable}`, async () => {
          const constraint = keyword === 'enum' ? ['ok', null] : [ref('Value')];
          const check = (value) =>
            run('3.0.3', {
              response,
              schemas: { Value: literal('ok') },
              schema: {
                type: 'object',
                properties: { value: { nullable, [keyword]: constraint } },
              },
              input: { value },
            });
          assert.deepEqual(await check('ok'), [200, { value: 'ok' }]);
          for (const value of ['bad', null]) {
            const [status, message] = await check(value);
            if (keyword === 'enum' && value === null) {
              assert.deepEqual([status, message], [200, { value: null }]);
            } else {
              assert.equal(status, response ? 500 : 400);
              assert.match(message, /\/value must/);
            }
          }
        });
      }
    }
  }
});
