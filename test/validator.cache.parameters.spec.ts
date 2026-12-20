import { strict as assert } from 'node:assert';
import * as express from 'express';
import * as request from 'supertest';
import { middleware } from '../src';
import { OpenAPIV3 } from '../src/framework/types';

const quantity = { type: 'integer', minimum: 2, default: 4 };
const pointer = '#/components/schemas/Q';
const alternatives = [{ type: 'integer' }, { type: 'string' }];

function client(
  openapi: string,
  siblings: object = {},
  schemas: object = { Q: quantity },
  $ref = pointer,
  location = 'query',
  options = {},
) {
  const get = {
    parameters: [{ name: 'q', in: location, schema: { $ref, ...siblings } }],
    responses: { 200: { description: 'OK' } },
  };
  const apiSpec = {
    openapi,
    info: { title: 'Parameter refs', version: '1' },
    components: $ref.startsWith('#/components/parameters/')
      ? {
          parameters: {
            id: { name: 'id', in: 'query', schema: quantity },
            Q: { name: 'n', in: 'query', schema: quantity },
          },
        }
      : { schemas },
    paths: { '/items': { get } },
  };
  const app = express();
  app.use(middleware({ apiSpec: apiSpec as OpenAPIV3.DocumentV3, ...options }));
  app.get('/items', (req, res) => {
    res.json({ q: location === 'header' ? req.headers.q : req.query.q });
  });
  app.use(((err, _req, res, _next) => {
    res.status(err.status || 500).send(err.message);
  }) as express.ErrorRequestHandler);
  return request(app);
}

describe('referenced parameter validation', () => {
  for (const openapi of ['3.0.3', '3.1.0']) {
    for (const key of ['Q', 'id', 'Thing/properties/q']) {
      it(`resolves ${key} with a component named id in ${openapi}`, async () => {
        const api = client(
          openapi,
          {},
          {
            id: quantity,
            Q: quantity,
            Thing: { type: 'object', properties: { q: quantity } },
          },
          '#/components/schemas/' + key,
        );
        await api.get('/items?q=3').expect(200, { q: 3 });
        await api.get('/items?q=1').expect(400, /must be >= 2/);
        await api.get('/items').expect(200, { q: 4 });
        await api.get('/items?q=3').expect(200, { q: 3 });
      });
    }
    for (const nullable of [true, false]) {
      it(`handles nullable ${nullable} beside a reference in ${openapi}`, async () => {
        const api = client(openapi, { nullable });
        await api.get('/items').expect(200, { q: 4 });
        await api.get('/items?q=3').expect(200, { q: 3 });
        await api.get('/items?q=1').expect(400, /must be >= 2/);
      });
    }
    for (const keyword of ['oneOf', 'anyOf']) {
      it(`preserves integer coercion through ${keyword} in ${openapi}`, async () => {
        const api = client(openapi, { [keyword]: alternatives });
        await api.get('/items?q=3').expect(200, { q: 3 });
        await api.get('/items').expect(200, { q: 4 });
        await api.get('/items?q=1').expect(400, /must be >= 2/);
      });
    }
  }

  it('ignores 3.0 reference siblings including constraints and defaults', async () => {
    const api = client('3.0.3', { minimum: 5, default: 6 });
    await api.get('/items?q=3').expect(200, { q: 3 });
    await api.get('/items').expect(200, { q: 4 });
  });

  it('resolves 3.0 header references with a component named id', async () => {
    const api = client(
      '3.0.3',
      { maximum: 2 },
      { Q: quantity, id: { type: 'string' } },
      pointer,
      'header',
    );
    await api.get('/items').set('q', '3').expect(200, { q: 3 });
    await api
      .get('/items')
      .set('q', '1')
      .expect(400, /must be >= 2/);
  });

  it('applies 3.1 sibling constraints and explicit default', async () => {
    const api = client('3.1.0', { minimum: 5, default: 6 });
    await api.get('/items?q=3').expect(400, /must be >= 5/);
    await api.get('/items').expect(200, { q: 6 });
    await api.get('/items?q=5').expect(200, { q: 5 });
  });

  it('enforces 3.1 alternatives against the coerced value', async () => {
    const api = client('3.1.0', {
      anyOf: [{ type: 'string' }, { minimum: 5 }],
    });
    await api.get('/items?q=3').expect(400, /must be >= 5|must be string/);
    await api.get('/items?q=5').expect(200, { q: 5 });
  });

  it('resolves pointers through a 3.0 parameter dictionary containing id', async () => {
    const api = client('3.0.3', {}, {}, '#/components/parameters/Q/schema');
    await api.get('/items?q=3').expect(200, { q: 3 });
  });

  for (const keyword of ['$anchor', '$dynamicAnchor']) {
    it(`resolves local ${keyword} in 3.1`, async () => {
      const api = client(
        '3.1.0',
        {},
        { Q: { ...quantity, [keyword]: 'amount' } },
        '#amount',
      );
      await api.get('/items?q=3').expect(200, { q: 3 });
      await api.get('/items?q=1').expect(400, /must be >= 2/);
    });
  }

  it('keeps 3.1 property annotations from the referenced schema', async () => {
    const api = client(
      '3.1.0',
      { type: 'object', unevaluatedProperties: false },
      {
        Q: { type: 'object', properties: { x: { type: 'integer' } } },
      },
    );
    await api.get('/items?x=3').expect(200, { q: { x: 3 } });
    await api
      .get('/items')
      .query({ q: JSON.stringify({ x: 3, other: 4 }) })
      .expect(400, /unevaluated/);
  });

  it('keeps 3.1 item annotations from the referenced schema', async () => {
    const api = client(
      '3.1.0',
      { type: 'array', unevaluatedItems: false },
      {
        Q: {
          type: 'array',
          prefixItems: [{ type: 'integer' }],
          minItems: 1,
          maxItems: 1,
        },
      },
    );
    await api.get('/items?q=3').expect(200, { q: [3] });
  });

  it('preserves coercion for 3.1 composed targets and nested alternatives', async () => {
    const api = client(
      '3.1.0',
      { oneOf: alternatives },
      { Q: { allOf: [quantity] } },
    );
    await api.get('/items?q=3').expect(200, { q: 3 });
    const array = client(
      '3.1.0',
      { items: { anyOf: alternatives } },
      { Q: { type: 'array', items: quantity } },
    );
    await array.get('/items?q=3').expect(200, { q: [3] });
  });

  it('checks the wire string and exposes one deserialized value for 3.1', async () => {
    let calls = 0;
    const api = client(
      '3.1.0',
      { oneOf: alternatives, pattern: '^2025' },
      {
        Q: { type: 'string', format: 'date' },
      },
      pointer,
      'query',
      {
        serDes: [
          {
            format: 'date',
            deserialize: (s: string) => {
              calls++;
              return new Date(s);
            },
          },
        ],
      },
    );
    await api
      .get('/items?q=2025-01-01')
      .expect(200, { q: '2025-01-01T00:00:00.000Z' });
    assert.equal(calls, 1);
    await api.get('/items?q=2024-01-01').expect(400, /pattern/);
  });

  it('uses a sibling type when the target has no type in 3.1', async () => {
    const api = client('3.1.0', { type: 'integer' }, { Q: {} });
    await api.get('/items?q=3').expect(200, { q: 3 });
    await api.get('/items?q=invalid').expect(400, /integer/);
  });
  for (const name of ['default', 'format', 'properties', 'enum']) {
    it(`resolves an anchor on a component named ${name}`, async () => {
      const api = client(
        '3.1.0',
        {},
        {
          [name]: { ...quantity, $anchor: 'amount' },
        },
        '#amount',
      );
      await api.get('/items?q=3').expect(200, { q: 3 });
      await api.get('/items?q=1').expect(400, /must be >= 2/);
    });
  }

  it('coerces array items typed only beside a 3.1 reference', async () => {
    const api = client(
      '3.1.0',
      { items: { type: 'integer', minimum: 2 } },
      { Q: { type: 'array', minItems: 1 } },
    );
    await api.get('/items?q=3&q=4').expect(200, { q: [3, 4] });
    await api.get('/items?q=1&q=4').expect(400, /must be >= 2/);
  });

  it('coerces object properties typed only beside a 3.1 reference', async () => {
    const api = client(
      '3.1.0',
      { properties: { x: { type: 'integer' } } },
      { Q: { type: 'object', properties: { x: {} } } },
    );
    await api.get('/items?x=3').expect(200, { q: { x: 3 } });
    await api.get('/items?x=x').expect(400, /integer/);
  });

  it('applies composed constraints to the coerced sibling type', async () => {
    const api = client(
      '3.1.0',
      { type: 'integer' },
      { Q: { allOf: [{ minimum: 2 }] } },
    );
    await api.get('/items?q=3').expect(200, { q: 3 });
    await api.get('/items?q=1').expect(400, /must be >= 2/);
  });

  it('coerces items supplied by a referenced sibling schema', async () => {
    const api = client(
      '3.1.0',
      { items: { $ref: '#/components/schemas/I' } },
      { Q: { type: 'array' }, I: quantity },
    );
    await api.get('/items?q=3').expect(200, { q: [3] });
    await api.get('/items?q=1').expect(400, /must be >= 2/);
  });

  it('recognizes exploded properties declared only by a sibling', async () => {
    const api = client(
      '3.1.0',
      { properties: { x: { type: 'integer' } } },
      { Q: { type: 'object' } },
    );
    await api.get('/items?x=3').expect(200, { q: { x: 3 } });
  });

  for (const type of ['integer', 'number']) {
    for (const first of [type, 'string']) {
      it(`narrows a referenced 3.1 anyOf to ${type} with ${first} first`, async () => {
        const branches = [{ type, minimum: 2 }, { type: 'string' }];
        const api = client(
          '3.1.0',
          { type, maximum: 9, default: 4 },
          { Q: { anyOf: first === type ? branches : branches.reverse() } },
        );
        await api.get('/items?q=5').expect(200, { q: 5 });
        await api.get('/items?q=bad').expect(400, /integer|number/);
        await api.get('/items?q=1').expect(400, /must be >= 2/);
        await api.get('/items?q=10').expect(400, /must be <= 9/);
        await api.get('/items').expect(200, { q: 4 });
        await api.get('/items?q=5.5').expect(type === 'integer' ? 400 : 200);
        await api.get('/items?q=5').expect(200, { q: 5 });
      });
    }
  }

  for (const { type, branch, value, expected, target } of [
    { type: 'boolean', branch: 'boolean', value: 'true', expected: true },
    { type: 'string', branch: 'integer', value: '003', expected: '003' },
    { type: ['integer', 'null'], branch: 'integer', value: '003', expected: 3 },
    {
      type: 'number',
      branch: 'integer',
      value: '003',
      expected: 3,
      target: 'number',
    },
  ]) {
    it(`preserves the explicit 3.1 ${type} type across anyOf branch orders`, async () => {
      const branches = [{ type: branch }, { type: 'string' }];
      for (const anyOf of [branches, [...branches].reverse()]) {
        const api = client(
          '3.1.0',
          { type },
          {
            Q: { ...(target && { type: target }), anyOf },
          },
        );
        await api.get('/items?q=' + value).expect(200, { q: expected });
      }
    });
  }

  for (const first of ['integer', 'string']) {
    const branches = [{ type: 'integer', minimum: 2 }, { type: 'string' }];
    const anyOf = first === 'integer' ? branches : branches.reverse();
    it(`narrows referenced anyOf items with ${first} first`, async () => {
      const api = client(
        '3.1.0',
        { items: { type: 'integer' } },
        {
          Q: { type: 'array', items: { anyOf } },
        },
      );
      await api.get('/items?q=3&q=4').expect(200, { q: [3, 4] });
      await api.get('/items?q=1&q=4').expect(400, /must be >= 2/);
    });

    it(`narrows a referenced anyOf property with ${first} first`, async () => {
      const api = client(
        '3.1.0',
        { properties: { x: { type: 'integer' } } },
        {
          Q: { type: 'object', properties: { x: { anyOf } } },
        },
      );
      await api.get('/items?x=3').expect(200, { q: { x: 3 } });
      await api.get('/items?x=1').expect(400, /must be >= 2/);
    });
  }

  it('coerces a sibling narrowing a 3.1 union', async () => {
    const api = client(
      '3.1.0',
      { type: 'integer' },
      { Q: { type: ['integer', 'string'] } },
    );
    await api.get('/items?q=3').expect(200, { q: 3 });
    await api.get('/items?q=abc').expect(400);
  });

  it('preserves target properties when removing additional properties', async () => {
    const api = client(
      '3.1.0',
      { properties: { x: { type: 'integer' } } },
      {
        Q: {
          type: 'object',
          properties: { x: {}, y: { type: 'string' } },
          required: ['y'],
        },
      },
      pointer,
      'query',
      { validateRequests: { removeAdditional: 'all' } },
    );
    await api.get('/items?x=3&y=abc').expect(200, { q: { x: 3, y: 'abc' } });
  });

  it('coerces an open 3.1 tuple without applying items to its prefix', async () => {
    const api = client(
      '3.1.0',
      {
        prefixItems: [{ type: 'integer', minimum: 2 }],
        items: { type: 'boolean' },
      },
      { Q: { type: 'array' } },
    );
    await api.get('/items?q=3').expect(200, { q: [3] });
    await api.get('/items?q=3&q=false').expect(200, { q: [3, false] });
    await api.get('/items?q=1').expect(400, /must be >= 2/);
    await api.get('/items?q=3&q=foo').expect(400, /boolean/);
  });
});
