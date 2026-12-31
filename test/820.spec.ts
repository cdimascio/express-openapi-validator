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
              encoding: {
                description: { contentType: 'application/json' },
                listed: { contentType: 'text/plain, application/json' },
                plain: { contentType: 'text/plain' },
              },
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
          listed: ref('Description'),
          plain: ref('Description'),
          nullable: ref('Nullable'),
          tags: ref('Tags'),
          someTags: ref('SomeTags'),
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
      Nullable: { type: 'object', nullable: true },
      Tags: { type: 'array', items: { type: 'string' } },
      SomeTags: { type: 'array', minItems: 1, items: { type: 'string' } },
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

  it('should parse null for a referenced nullable object', async () =>
    upload()
      .field('nullable', 'null')
      .expect(200)
      .then((r) => expect(r.body.nullable).to.equal(null)));

  it('should only parse an object if its encoding allows JSON', async () => {
    const text = '{"imageNumber": 1}';
    const r = await upload().field('listed', text).expect(200);
    expect(r.body.listed).to.deep.equal({ imageNumber: 1 });
    const e = await upload().field('plain', text).expect(400);
    expect(e.body.errors[0].message).to.equal('must be object');
  });

  it('should validate the parsed object', async () =>
    upload()
      .field('description', '{"imageNumber": "one"}')
      .expect(400)
      .then((r) =>
        expect(r.body.errors[0].path).to.equal('/body/description/imageNumber'),
      ));

  it('should reject text that is not a JSON object', async () => {
    for (const text of ['one', '1', '[]', '{one']) {
      const r = await upload().field('description', text).expect(400);
      expect(r.body.errors[0].message).to.equal('must be object');
    }
  });

  it('should not try to parse ordinary text', async () => {
    const parse = JSON.parse;
    const parsed: string[] = [];
    JSON.parse = (text, reviver) => {
      parsed.push(text);
      return parse(text, reviver);
    };
    try {
      await upload(coercing)
        .field('description', 'ordinary text')
        .field('tags', '["ordinary text"]')
        .field('note', '{"ordinary": "text"}');
    } finally {
      JSON.parse = parse;
    }
    expect(parsed).not.to.include('ordinary text');
    expect(parsed).not.to.include('["ordinary text"]');
    expect(parsed).not.to.include('{"ordinary": "text"}');
  });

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

  const texts = ['a', '[]', '["a"]', '{"a":1}', '"a"', 'null', '1.0'];

  it('should keep a single field of a referenced array as one item', async () => {
    for (const name of ['tags', 'someTags']) {
      for (const text of texts) {
        const r = await upload(coercing).field(name, text).expect(200);
        expect(r.body[name]).to.deep.equal([text]);
      }
    }
  });

  it('should keep repeated fields of a referenced array', async () => {
    for (const target of [app, coercing]) {
      for (const name of ['tags', 'someTags']) {
        for (const text of texts) {
          const r = await upload(target)
            .field(name, text)
            .field(name, 'b')
            .expect(200);
          expect(r.body[name]).to.deep.equal([text, 'b']);
        }
      }
    }
  });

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
