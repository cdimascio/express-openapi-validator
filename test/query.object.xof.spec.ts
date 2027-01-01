import { expect } from 'chai';
import * as request from 'supertest';
import { createApp } from './common/app';
import { AppWithServer } from './common/app.common';

for (const openapi of ['3.0.3', '3.1.0']) {
  describe(`query parameter composed with a free-form object (${openapi})`, () => {
    let app: AppWithServer;

    before(async () => {
      const is31 = openapi.startsWith('3.1.');
      const map = {
        ...(is31 ? { $id: 'https://example.com/schemas/map' } : {}),
        type: 'object',
        additionalProperties: { type: 'string' },
      };
      const operation = (schema) => ({
        get: {
          parameters: [{ name: 'filter', in: 'query', schema }],
          responses: { 200: { description: 'ok' } },
        },
      });
      const apiSpec: any = {
        openapi,
        info: { title: 'free-form object', version: '1.0.0' },
        servers: [{ url: '/v1' }],
        paths: {
          '/oneOf': operation({ oneOf: [{ type: 'integer' }, map] }),
          '/anyOf': operation({
            anyOf: [{ type: 'integer' }, { type: 'object' }],
          }),
          '/allOf': operation({
            allOf: [
              { type: 'object' },
              { type: 'object', properties: { a: { type: 'integer' } } },
            ],
          }),
        },
      };
      app = await createApp({ apiSpec }, 3005, (app) => {
        app.use((req, res) => {
          res.json(req.query);
        });
      }, false);
      app.use((err, req, res, next) => {
        res.status(err.status ?? 500).json({ errors: err.errors });
      });
    });

    after(() => app.server.close());

    const get = (path: string) => request(app).get(`${app.basePath}${path}`);

    for (const path of ['/oneOf', '/anyOf', '/allOf']) {
      it(`should accept a request without the optional parameter (${path})`, async () =>
        get(path).expect(200));
    }

    for (const path of ['/oneOf', '/anyOf']) {
      it(`should accept each alternative (${path})`, async () => {
        await get(`${path}?filter=1`)
          .expect(200)
          .then((r) => expect(r.body).to.deep.equal({ filter: 1 }));
        await get(`${path}?filter=${encodeURIComponent('{"a":"b"}')}`)
          .expect(200)
          .then((r) => expect(r.body).to.deep.equal({ filter: { a: 'b' } }));
      });

      it(`should reject a value matching no alternative (${path})`, async () =>
        get(`${path}?filter=x`).expect(400));
    }

    it('should still collect the properties of the other members', async () => {
      await get('/allOf?a=1')
        .expect(200)
        .then((r) => expect(r.body).to.deep.equal({ filter: { a: 1 } }));
      await get('/allOf?a=x').expect(400);
    });
  });
}
