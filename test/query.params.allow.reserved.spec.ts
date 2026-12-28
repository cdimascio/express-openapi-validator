import { expect } from 'chai';
import * as request from 'supertest';
import { OpenAPIV3 } from '../src/framework/types';
import { createApp } from './common/app';
import { AppWithServer } from './common/app.common';

const parameter = (options: object = {}): OpenAPIV3.PathItemObject => ({
  get: {
    parameters: [
      { name: 'value', in: 'query', schema: { type: 'string' }, ...options },
    ],
    responses: { 200: { description: 'success' } },
  },
});

const tags = { schema: { type: 'array', items: { type: 'string' } } };

const paths = {
  '/unspecified': parameter(),
  '/no_explode': parameter({ ...tags, explode: false }),
  '/explode': parameter({ ...tags, explode: true }),
  '/allowed': parameter({ allowReserved: true }),
  '/not_allowed': parameter({ allowReserved: false }),
};

const createAppWith = (validateRequests: object | boolean) =>
  createApp(
    {
      apiSpec: {
        openapi: '3.0.3',
        info: { title: 'reserved characters', version: '1.0.0' },
        paths,
      },
      validateRequests,
    },
    3005,
    (app) =>
      app.get(Object.keys(paths), (req, res) => {
        res.json(req.query);
      }),
  );

describe('allowReservedInQueryParameters', () => {
  let app: AppWithServer;

  const get = (path: string) => request(app).get(path);

  describe('when true', () => {
    before(async () => {
      app = await createAppWith({ allowReservedInQueryParameters: true });
    });

    after(() => app.server.close());

    it('should allow reserved characters', async () =>
      get('/unspecified?value=1234:$@/ABC').expect(200, {
        value: '1234:$@/ABC',
      }));

    it('should not change how a plus sign is decoded', async () => {
      await get('/unspecified?value=1234+ABC').expect(200, {
        value: '1234 ABC',
      });
      await get('/unspecified?value=1234%2BABC').expect(200, {
        value: '1234+ABC',
      });
    });

    it('should allow reserved characters in array parameters', async () => {
      await get('/no_explode?value=a:b,c/d').expect(200, {
        value: ['a:b', 'c/d'],
      });
      await get('/explode?value=a:b&value=c/d').expect(200, {
        value: ['a:b', 'c/d'],
      });
    });

    it('should not allow reserved characters in parameters with allowReserved: false', async () => {
      const res = await get('/not_allowed?value=a:b').expect(400);
      expect(res.body.errors[0].path).to.equal('/query/value');
      await get('/not_allowed?value=a%3Ab').expect(200, { value: 'a:b' });
    });

    it('should reject unknown query parameters', async () =>
      get('/unspecified?other=a').expect(400));
  });

  [false, undefined].forEach((allowReservedInQueryParameters) => {
    describe(`when ${allowReservedInQueryParameters}`, () => {
      before(async () => {
        app = await createAppWith({ allowReservedInQueryParameters });
      });

      after(() => app.server.close());

      it('should only allow reserved characters in parameters with allowReserved: true', async () => {
        await get('/unspecified?value=a:b').expect(400);
        await get('/no_explode?value=a:b').expect(400);
        await get('/explode?value=a:b').expect(400);
        await get('/not_allowed?value=a:b').expect(400);
        await get('/allowed?value=a:b').expect(200, { value: 'a:b' });
      });
    });
  });
});
