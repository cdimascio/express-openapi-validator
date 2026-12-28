import { expect } from 'chai';
import * as request from 'supertest';
import { createApp } from './common/app';
import { AppWithServer } from './common/app.common';
import { OpenAPIV3, ValidateRequestOpts } from '../src/framework/types';

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

const spec = (): OpenAPIV3.DocumentV3 => ({
  openapi: '3.0.3',
  info: { title: 'multipart references', version: '1.0.0' },
  servers: [{ url: '/v1' }],
  paths: {
    '/upload': {
      post: {
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: ref('Upload'),
              encoding: { description: { contentType: 'application/json' } },
            },
          },
        },
        responses: { 200: { description: 'ok' } },
      },
    },
  },
  components: {
    schemas: {
      Upload: {
        type: 'object',
        properties: {
          image: { type: 'string', format: 'binary' },
          description: ref('Description'),
          alias: ref('Alias'),
          descriptions: ref('Descriptions'),
          tags: ref('Tags'),
          note: ref('Note'),
          inlineDescription: {
            type: 'object',
            required: ['imageNumber'],
            properties: { imageNumber: { type: 'number' } },
          },
          inlineDescriptions: { type: 'array', items: ref('Description') },
          inlineTags: { type: 'array', items: { type: 'string' } },
          inlineIds: { type: 'array', items: { type: 'integer' } },
        },
      },
      Description: {
        type: 'object',
        required: ['imageNumber'],
        properties: { imageNumber: { type: 'number' } },
      },
      Alias: ref('Description'),
      Descriptions: { type: 'array', items: ref('Description') },
      Tags: { type: 'array', items: { type: 'string' } },
      Note: { type: 'string' },
    },
  },
});

const start = (port: number, validateRequests: ValidateRequestOpts = {}) =>
  createApp({ apiSpec: spec(), validateRequests }, port, (app) => {
    app.post(`${app.basePath}/upload`, (req, res) => {
      res.json(req.body);
    });
  });

describe('#820 - multipart fields that reference a schema', () => {
  let app: AppWithServer;
  let coercing: AppWithServer;

  before(async () => {
    app = await start(3005);
    coercing = await start(3006, { coerceTypes: 'array' });
  });

  after(() => {
    app.server.close();
    coercing.server.close();
  });

  const upload = (target = app) =>
    request(target)
      .post(`${app.basePath}/upload`)
      .attach('image', 'package.json');

  it('should parse a referenced object', async () =>
    upload()
      .field('description', '{"imageNumber": 1}')
      .expect(200)
      .then((r) =>
        expect(r.body.description).to.deep.equal({ imageNumber: 1 }),
      ));

  it('should parse an object behind several references', async () =>
    upload()
      .field('alias', '{"imageNumber": 1}')
      .expect(200)
      .then((r) => expect(r.body.alias).to.deep.equal({ imageNumber: 1 })));

  it('should parse a referenced array', async () =>
    upload()
      .field('descriptions', '[{"imageNumber": 1}]')
      .expect(200)
      .then((r) =>
        expect(r.body.descriptions).to.deep.equal([{ imageNumber: 1 }]),
      ));

  it('should validate the parsed object', async () =>
    upload()
      .field('description', '{"imageNumber": "one"}')
      .expect(400)
      .then((r) =>
        expect(r.body.errors[0].path).to.equal('/body/description/imageNumber'),
      ));

  it('should reject text that is not JSON', async () =>
    upload()
      .field('description', 'one')
      .expect(400)
      .then((r) =>
        expect(r.body.errors[0].message).to.equal('must be object'),
      ));

  it('should keep a referenced string that looks like JSON', async () =>
    upload()
      .field('note', '{"imageNumber": 1}')
      .expect(200)
      .then((r) => expect(r.body.note).to.equal('{"imageNumber": 1}')));

  it('should keep the items of a bracketed referenced array', async () => {
    for (const text of ['1', 'null', '["a"]']) {
      const r = await upload().field('tags[]', text).expect(200);
      expect(r.body.tags).to.deep.equal([text]);
    }
  });

  it('should keep text that is coerced to a referenced array', async () => {
    for (const text of ['12345678901234567890', '"a"', 'null', '{"a":1}']) {
      const r = await upload(coercing).field('tags', text).expect(200);
      expect(r.body.tags).to.deep.equal([text]);
    }
  });

  it('should parse a referenced array before coercing it', async () =>
    upload(coercing)
      .field('tags', '["a"]')
      .expect(200)
      .then((r) => expect(r.body.tags).to.deep.equal(['a'])));

  it('should still parse a bracketed field of an inline schema', async () => {
    const fields = {
      inlineDescription: { imageNumber: 1 },
      inlineDescriptions: [{ imageNumber: 1 }],
      inlineTags: ['a', 'b'],
      inlineIds: [1, 2],
    };
    for (const target of [app, coercing]) {
      for (const [name, value] of Object.entries(fields)) {
        const r = await upload(target)
          .field(`${name}[]`, JSON.stringify(value))
          .expect(200);
        expect(r.body[name]).to.deep.equal(value);
      }
    }
  });

  it('should still parse a scalar that is coerced to an inline array', async () => {
    for (const [text, item] of [
      ['"a"', 'a'],
      ['1.0', '1'],
    ]) {
      const r = await upload(coercing).field('inlineTags', text).expect(200);
      expect(r.body.inlineTags).to.deep.equal([item]);
    }
  });
});
