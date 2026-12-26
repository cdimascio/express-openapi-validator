import { expect } from 'chai';
import * as request from 'supertest';
import { createApp } from './common/app';
import { AppWithServer } from './common/app.common';
import { OpenAPIV3 } from '../src/framework/types';

const ids: OpenAPIV3.SchemaObject = {
  type: 'array',
  items: { type: 'integer' },
};

const operation = (
  parameter: OpenAPIV3.ParameterObject,
): OpenAPIV3.PathItemObject => ({
  get: {
    parameters: [parameter],
    responses: { 200: { description: 'ok' } },
  },
});

describe('#1313 - default style of header and cookie arrays', () => {
  let app: AppWithServer;

  before(async () => {
    const apiSpec: OpenAPIV3.DocumentV3 = {
      openapi: '3.0.3',
      info: { title: 'default style', version: '1.0.0' },
      servers: [{ url: '/v1' }],
      paths: {
        '/header': operation({ name: 'X-Ids', in: 'header', schema: ids }),
        '/cookie': operation({ name: 'ids', in: 'cookie', schema: ids }),
        '/cookie_form': operation({
          name: 'ids',
          in: 'cookie',
          style: 'form',
          schema: ids,
        }),
      },
    };
    app = await createApp({ apiSpec }, 3005, (app) => {
      app.get(`${app.basePath}/header`, (req, res) => {
        res.json({ ids: req.headers['x-ids'] });
      });
      app.get(
        [`${app.basePath}/cookie`, `${app.basePath}/cookie_form`],
        (req, res) => {
          res.json({ ids: req.cookies.ids });
        },
      );
    });
  });

  after(() => app.server.close());

  it('should parse a header array', async () =>
    request(app)
      .get(`${app.basePath}/header`)
      .set('X-Ids', '1,2,3')
      .expect(200)
      .then((r) => expect(r.body.ids).to.deep.equal([1, 2, 3])));

  it('should still validate the header array items', async () =>
    request(app)
      .get(`${app.basePath}/header`)
      .set('X-Ids', '1,x')
      .expect(400)
      .then((r) => expect(r.body.errors[0].path).to.equal('/headers/x-ids/1')));

  it('should accept a request without the optional header', async () =>
    request(app).get(`${app.basePath}/header`).expect(200));

  // The result must not depend on writing out the default style.
  for (const path of ['cookie', 'cookie_form']) {
    it(`should parse a cookie array (${path})`, async () =>
      request(app)
        .get(`${app.basePath}/${path}`)
        .set('Cookie', 'ids=1,2,3')
        .expect(200)
        .then((r) => expect(r.body.ids).to.deep.equal([1, 2, 3])));
  }
});
