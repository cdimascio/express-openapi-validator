import * as express from 'express';
import * as request from 'supertest';
import { expect } from 'chai';
import { middleware } from '../src';
import { OpenAPIV3 } from '../src/framework/types';
import { scopedLocalSchema } from '../src/middlewares/parsers/schema.traverser';

describe('deepObject array properties (#657)', () => {
  const Tags = {
    type: 'array',
    items: { type: 'integer', minimum: 0 },
  } as const;
  const Filter = {
    type: 'object',
    properties: { tags: { $ref: '#/components/schemas/Tags' } },
  } as const;
  const ref = { $ref: '#/components/schemas/Filter' };
  const cases = {
    'referenced property': Filter,
    'referenced object': ref,
    'inline allOf': {
      allOf: [{ type: 'object' as const, properties: { tags: Tags } }],
    },
    'referenced allOf': { allOf: [ref] },
  };

  const info = { title: 'Test', version: '1' };
  for (const version of [
    { openapi: '3.0.3', info },
    { openapi: '3.1.0', info: { ...info, summary: 'Test' }, webhooks: {} },
  ] as const) {
    for (const [name, schema] of Object.entries(cases)) {
      it(`validates one and multiple items with ${name} in ${version.openapi}`, async () => {
        const app = express();
        app.set('query parser', 'extended');
        app.use(
          middleware({
            apiSpec: {
              ...version,
              components: { schemas: { Tags, Filter } },
              paths: {
                '/': {
                  get: {
                    parameters: [
                      { name: 'filter', in: 'query', style: 'deepObject', schema },
                    ],
                    responses: { 200: { description: 'OK' } },
                  },
                },
              },
            },
          }),
        );
        app.get('/', (req, res) => {
          res.json(req.query);
        });

        const single = await request(app).get('/?filter[tags]=7').expect(200);
        expect(single.body.filter.tags).to.deep.equal([7]);
        const repeated = await request(app)
          .get('/?filter[tags]=7&filter[tags]=8')
          .expect(200);
        expect(repeated.body.filter.tags).to.deep.equal([7, 8]);
        await request(app).get('/?filter[tags]=-1').expect(400);
      });
    }
  }

  for (const type of ['integer', 'string'] as const) {
    it(`keeps an empty nullable array of ${type} items null`, async () => {
      const app = express();
      app.set('query parser', 'extended');
      const tags = { type: 'array', nullable: true, items: { type } } as const;
      const schema = { type: 'object', properties: { tags } } as const;
      app.use(
        middleware({
          apiSpec: {
            openapi: '3.0.3',
            info,
            paths: {
              '/': {
                get: {
                  parameters: [
                    { name: 'filter', in: 'query', style: 'deepObject', schema },
                  ],
                  responses: { 200: { description: 'OK' } },
                },
              },
            },
          },
        }),
      );
      app.get('/', (req, res) => {
        res.json(req.query);
      });

      const empty = await request(app).get('/?filter[tags]=').expect(200);
      expect(empty.body.filter.tags).to.equal(null);
      const single = await request(app).get('/?filter[tags]=7').expect(200);
      expect(single.body.filter.tags).to.deep.equal(type === 'integer' ? [7] : ['7']);
    });
  }

  function app31(schema: object, schemas: Record<string, object> = {}) {
    const app = express();
    app.set('query parser', 'extended');
    const apiSpec = {
      openapi: '3.1.0',
      info: { ...info, summary: 'Test' },
      webhooks: {},
      components: { schemas },
      paths: {
        '/': {
          get: {
            parameters: [
              {
                name: 'filter',
                in: 'query',
                style: 'deepObject',
                explode: true,
                schema,
              },
            ],
            responses: { 200: { description: 'OK' } },
          },
        },
      },
    };
    app.use(middleware({ apiSpec: apiSpec as OpenAPIV3.DocumentV3_1 }));
    app.get('/', (req, res) => {
      res.json(req.query);
    });
    return app;
  }

  it('resolves a local pointer relative to the parameter $id, not the Ajv root', async () => {
    const app = app31(
      {
        $id: 'https://example.org/filter',
        type: 'object',
        $defs: { '0': { type: 'string' }, Tags },
        properties: {
          q: { $ref: '#/$defs/0' },
          tags: { $ref: '#/$defs/Tags' },
        },
      },
      { T: { type: 'array', items: { type: 'string' } } },
    );
    await request(app)
      .get('/?filter[q]=a')
      .expect(200, { filter: { q: 'a' } });
    await request(app)
      .get('/?filter[q]=a&filter[tags]=7')
      .expect(200, {
        filter: { q: 'a', tags: [7] },
      });
    await request(app).get('/?filter[tags]=-1').expect(400);
  });

  it('keeps resource scope inside referenced objects and allOf members', async () => {
    const app = app31(
      { allOf: [{ $ref: '#/components/schemas/Filter' }] },
      {
        Filter: {
          $id: 'https://example.org/referenced-filter',
          type: 'object',
          $defs: { Tags: { type: 'string' }, Numbers: Tags },
          properties: {
            q: { $ref: '#/$defs/Tags' },
            tags: { $ref: '#/$defs/Numbers' },
          },
        },
      },
    );
    await request(app)
      .get('/?filter[q]=a&filter[tags]=7')
      .expect(200, { filter: { q: 'a', tags: [7] } });
  });

  it('uses the closest identified resource inside an inline allOf member', async () => {
    const app = app31({
      $id: 'https://example.org/outer',
      type: 'object',
      $defs: { Tags: { type: 'string' } },
      properties: { q: { $ref: '#/$defs/Tags' } },
      allOf: [
        {
          $id: 'https://example.org/inner',
          type: 'object',
          $defs: { Tags },
          properties: { tags: { $ref: '#/$defs/Tags' } },
        },
      ],
    });
    await request(app)
      .get('/?filter[q]=a&filter[tags]=7')
      .expect(200, {
        filter: { q: 'a', tags: [7] },
      });
  });

  it('leaves encoded slashes in scoped references to Ajv', async () => {
    const app = app31({
      $id: 'https://example.org/filter',
      type: 'object',
      $defs: {
        'A/items': { type: 'string' },
        A: { type: 'array', items: Tags },
      },
      properties: {
        q: { $ref: '#/$defs/A%2Fitems' },
        r: { $ref: '#/$defs/A%2fitems' },
        tags: { $ref: '#/$defs/A/items' },
      },
    });
    await request(app)
      .get('/?filter[q]=a&filter[r]=b&filter[tags]=7')
      .expect(200, { filter: { q: 'a', r: 'b', tags: [7] } });
  });

  it('follows scoped pointer chains and decodes escaped pointer tokens', () => {
    const inner = {
      $id: 'https://example.org/inner-tags',
      $defs: {
        Alias: { $ref: '#/$defs/a~1b' },
        'a/b': Tags,
      },
      $ref: '#/$defs/Alias',
    };
    const outer = {
      $id: 'https://example.org/outer-filter',
      $defs: { Alias: { type: 'string' } },
    };
    expect(scopedLocalSchema(outer, inner, true)).to.deep.equal({
      schema: Tags,
      resource: inner,
    });
  });

  it('does not guess the shape through cycles, resource crossings or reference siblings', () => {
    const resource = {
      $defs: {
        A: { $ref: '#/$defs/B' },
        B: { $ref: '#/$defs/A' },
        Nested: { $id: 'https://example.org/nested', $defs: { Tags } },
        Tags,
      },
    };
    expect(scopedLocalSchema(resource, { $ref: '#/$defs/A' }, true)).to.equal(
      undefined,
    );
    expect(
      scopedLocalSchema(resource, { $ref: '#/$defs/Nested/$defs/Tags' }, true),
    ).to.equal(undefined);
    expect(
      scopedLocalSchema(
        resource,
        { $ref: '#/$defs/Tags', type: ['array', 'string'] },
        true,
      ),
    ).to.equal(undefined);
  });

  it('keeps an anchored or absolute reference on the validation path', async () => {
    const app = app31(
      {
        type: 'object',
        properties: {
          q: { $ref: 'https://example.org/text' },
          tags: { $ref: '#anchored-tags' },
          direct: Tags,
        },
      },
      {
        Text: { $id: 'https://example.org/text', type: 'string' },
        AnchoredTags: { ...Tags, $anchor: 'anchored-tags' },
      },
    );
    await request(app)
      .get('/?filter[q]=a&filter[direct]=7')
      .expect(200, { filter: { q: 'a', direct: [7] } });
    await request(app)
      .get('/?filter[tags]=7&filter[tags]=8')
      .expect(200, { filter: { tags: [7, 8] } });
    // This normalization only handles JSON pointers with a known scope.
    await request(app).get('/?filter[tags]=7').expect(400);
  });

  it('does not insert absent optional arrays in a sparse request', async () => {
    const properties = Object.fromEntries(
      Array.from({ length: 128 }, (_, i) => ['tag' + i, Tags]),
    );
    const app = app31({
      type: 'object',
      properties: { ...properties, q: { type: 'string' } },
    });
    await request(app)
      .get('/?filter[q]=a')
      .expect(200, { filter: { q: 'a' } });
    await request(app)
      .get('/?filter[q]=a&filter[tag127]=7')
      .expect(200, { filter: { q: 'a', tag127: [7] } });
  });

  it('treats a singleton array type list as a non-nullable array in 3.1', async () => {
    const app = app31({
      type: 'object',
      properties: {
        tags: { ...Tags, type: ['array'] },
        strings: { type: ['array'], items: { type: 'string' } },
      },
    });
    await request(app)
      .get('/?filter[tags]=7&filter[strings]=')
      .expect(200, { filter: { tags: [7], strings: [''] } });
    await request(app)
      .get('/?filter[tags]=7&filter[tags]=8')
      .expect(200, { filter: { tags: [7, 8] } });
    await request(app).get('/?filter[tags]=-1').expect(400);
  });

  for (const type of [
    ['array', 'null'],
    ['null', 'array'],
  ]) {
    it(`normalizes the nullable array union ${type.join(', ')} but not mixed types`, async () => {
      const app = app31({
        type: 'object',
        properties: {
          tags: { ...Tags, type },
          strings: { type, items: { type: 'string' } },
          mixed: {
            type: ['array', 'string', 'null'],
            items: { type: 'string' },
          },
        },
      });
      await request(app)
        .get('/?filter[tags]=7&filter[strings]=a&filter[mixed]=a')
        .expect(200, { filter: { tags: [7], strings: ['a'], mixed: 'a' } });
      await request(app)
        .get('/?filter[tags]=&filter[strings]=')
        .expect(200, { filter: { tags: null, strings: null } });
      await request(app)
        .get('/?filter[tags]=7&filter[tags]=8')
        .expect(200, { filter: { tags: [7, 8] } });
      await request(app).get('/?filter[tags]=-1').expect(400);
    });
  }
});
