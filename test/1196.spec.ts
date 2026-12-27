import { expect } from 'chai';
import * as request from 'supertest';
import { createApp } from './common/app';
import { AppWithServer } from './common/app.common';
import { OpenAPIV3 } from '../src/framework/types';

const isExpress5 = require('express/package.json').version.startsWith('5');

describe('#1196 Express query parser bracket-notation arrays', () => {
  let app: AppWithServer;

  const apiSpec: OpenAPIV3.DocumentV3 = {
    openapi: '3.0.0',
    info: { title: 'Issue 1196', version: '1.0.0' },
    servers: [{ url: '/v1' }],
    paths: {
      '/items': {
        get: {
          parameters: [
            {
              name: 'tags',
              in: 'query',
              schema: {
                type: 'array',
                items: { type: 'string' },
              },
            },
          ],
          responses: {
            '200': { description: 'ok' },
          },
        },
      },
      '/ids': {
        get: {
          parameters: [
            {
              name: 'ids',
              in: 'query',
              schema: {
                type: 'array',
                items: { type: 'integer' },
              },
            },
          ],
          responses: {
            '200': { description: 'ok' },
          },
        },
      },
      '/filter': {
        get: {
          parameters: [
            {
              name: 'filter',
              in: 'query',
              style: 'deepObject',
              explode: true,
              schema: {
                type: 'object',
                properties: {
                  a: { type: 'string' },
                  b: { type: 'string' },
                },
              },
            },
          ],
          responses: {
            '200': { description: 'ok' },
          },
        },
      },
      '/literal': {
        get: {
          parameters: [
            {
              name: 'filter[name]',
              in: 'query',
              schema: { type: 'string' },
            },
            {
              name: 'tags[]',
              in: 'query',
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': { description: 'ok' },
          },
        },
      },
    },
  };

  before(async () => {
    app = await createApp(
      { apiSpec, validateRequests: true, validateResponses: false },
      3119,
      (app) => {
        app.get(`${app.basePath}/items`, (req, res) => {
          res.json(req.query);
        });
        app.get(`${app.basePath}/ids`, (req, res) => {
          res.json(req.query);
        });
        app.get(`${app.basePath}/filter`, (req, res) => {
          res.json(req.query);
        });
        app.get(`${app.basePath}/literal`, (req, res) => {
          res.json(req.query);
        });
      },
    );
  });

  after(() => {
    app.server.close();
  });

  it('should accept repeated tags[] values', async () => {
    const res = await request(app)
      .get(`${app.basePath}/items?tags[]=foo&tags[]=bar`)
      .expect(200);

    expect(res.body.tags).to.deep.equal(['foo', 'bar']);
    expect(res.body).to.not.have.property('tags[]');
  });

  it('should preserve 21 repeated tags[] values in order', async () => {
    const values = Array.from({ length: 21 }, (_, i) => `v${i}`);
    const query = values.map((value) => `tags[]=${value}`).join('&');
    const res = await request(app)
      .get(`${app.basePath}/items?${query}`)
      .expect(200);

    expect(res.body.tags).to.deep.equal(values);
    expect(res.body).to.not.have.property('tags[]');
  });

  it('should accept a single tags[] value', async () => {
    const res = await request(app)
      .get(`${app.basePath}/items?tags[]=foo`)
      .expect(200);

    expect(res.body.tags).to.deep.equal(['foo']);
    expect(res.body).to.not.have.property('tags[]');
  });

  it('should keep commas inside a tags[] value', async () => {
    const res = await request(app)
      .get(`${app.basePath}/items?tags[]=foo,bar&tags[]=baz`)
      .expect(200);

    expect(res.body.tags).to.deep.equal(['foo,bar', 'baz']);
  });

  it('should keep reserved characters inside tags[] values', async () => {
    const res = await request(app)
      .get(`${app.basePath}/items?tags[]=a%26b&tags[]=c%3Dd`)
      .expect(200);

    expect(res.body.tags).to.deep.equal(['a&b', 'c=d']);
  });

  it('should coerce integer arrays supplied with tags[] notation', async () => {
    const res = await request(app)
      .get(`${app.basePath}/ids?ids[]=1&ids[]=2`)
      .expect(200);

    expect(res.body.ids).to.deep.equal([1, 2]);
  });

  it('should continue to accept repeated tags values without brackets', async () => {
    const res = await request(app)
      .get(`${app.basePath}/items?tags=foo&tags=bar`)
      .expect(200);

    expect(res.body.tags).to.deep.equal(['foo', 'bar']);
  });

  it('should continue to parse nested object bracket notation', async () => {
    const res = await request(app)
      .get(`${app.basePath}/filter?filter[a]=1&filter[b]=2`)
      .expect(200);

    expect(res.body.filter).to.deep.equal({ a: '1', b: '2' });
  });

  it('should reject unknown query parameters after bracket rewriting', async () => {
    await request(app)
      .get(`${app.basePath}/items?tags[]=foo&extra=1`)
      .expect(400);
  });

  (isExpress5 ? it : it.skip)(
    'should preserve literal bracket parameter names declared in the spec',
    async () => {
      const res = await request(app)
        .get(`${app.basePath}/literal?filter[name]=alpha&tags[]=beta`)
        .expect(200);

      expect(res.body).to.have.property('filter[name]', 'alpha');
      expect(res.body).to.have.property('tags[]', 'beta');
      expect(res.body).to.not.have.property('filter');
      expect(res.body).to.not.have.property('tags');
    },
  );
});

['3.0.0', '3.1.0'].forEach((openapi, index) => {
  describe(`#1196 deepObject repeated nested values - OpenAPI ${openapi}`, () => {
    let app: AppWithServer;

    const apiSpec = {
      openapi,
      info: { title: 'Issue 1196 deepObject', version: '1.0.0' },
      servers: [{ url: '/v1' }],
      paths: {
        '/filter-string': {
          get: {
            parameters: [
              {
                name: 'filter',
                in: 'query',
                style: 'deepObject',
                explode: true,
                schema: {
                  type: 'object',
                  properties: {
                    a: { type: 'string' },
                  },
                },
              },
            ],
            responses: {
              '200': { description: 'ok' },
            },
          },
        },
        '/filter-array': {
          get: {
            parameters: [
              {
                name: 'filter',
                in: 'query',
                style: 'deepObject',
                explode: true,
                schema: {
                  type: 'object',
                  properties: {
                    a: {
                      type: 'array',
                      items: { type: 'string' },
                    },
                  },
                },
              },
            ],
            responses: {
              '200': { description: 'ok' },
            },
          },
        },
      },
    };

    before(async () => {
      app = await createApp(
        {
          apiSpec: apiSpec as any,
          validateRequests: true,
          validateResponses: false,
        },
        3120 + index,
        (app) => {
          app.get(`${app.basePath}/filter-string`, (req, res) => {
            res.json(req.query);
          });
          app.get(`${app.basePath}/filter-array`, (req, res) => {
            res.json(req.query);
          });
        },
      );
    });

    after(() => {
      app.server.close();
    });

    it('should reject multiple values for a nested string property', async () => {
      await request(app)
        .get(`${app.basePath}/filter-string?filter[a]=one&filter[a]=two`)
        .expect(400)
        .then((r) => {
          expect(r.body.errors).to.be.an('array');
        });
    });

    it('should accept and preserve multiple values for a nested string array', async () => {
      const res = await request(app)
        .get(`${app.basePath}/filter-array?filter[a]=one&filter[a]=two`)
        .expect(200);

      expect(res.body.filter).to.deep.equal({ a: ['one', 'two'] });
    });

    for (const key of ['filter[a]', 'filter[a][]']) {
      (isExpress5 ? it : it.skip)(
        `should preserve 21 repeated ${key} values in order with the simple parser`,
        async () => {
          const values = Array.from({ length: 21 }, (_, i) => `v${i}`);
          const query = values.map((value) => `${key}=${value}`).join('&');
          const res = await request(app)
            .get(`${app.basePath}/filter-array?${query}`)
            .expect(200);

          expect(res.body.filter).to.deep.equal({ a: values });
        },
      );
    }
  });
});
