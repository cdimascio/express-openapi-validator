import * as express from 'express';
import * as request from 'supertest';
import { expect } from 'chai';
import { middleware } from '../src';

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
});
