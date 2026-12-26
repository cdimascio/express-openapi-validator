import * as path from 'path';
import { expect } from 'chai';
import * as request from 'supertest';
import { createApp } from './common/app';
import { AppWithServer } from './common/app.common';
import { encodeLocalRefs } from '../src/framework/encode.refs';

describe('shared files bundled under a templated path', () => {
  let app: AppWithServer;

  before(async () => {
    app = await createApp(
      {
        apiSpec: path.join(
          'test',
          'resources',
          'bundled.path.refs',
          'openapi.yaml',
        ),
        validateResponses: true,
      },
      3005,
      (app) => {
        app.get(`${app.basePath}/items/:color`, (req, res) => {
          res.json({ name: req.params.color });
        });
        app.get(`${app.basePath}/items`, (req, res) => {
          res.json(req.query.color === 'blue' ? [{}] : [{ name: 'item' }]);
        });
      },
    );
  });

  after(() => {
    app.server.close();
  });

  it('should accept the spec and valid requests', async () => {
    await request(app).get(`${app.basePath}/items/red`).expect(200);
    await request(app).get(`${app.basePath}/items?color=red`).expect(200);
  });

  it('should validate a request against the shared file', async () => {
    const { body } = await request(app)
      .get(`${app.basePath}/items?color=green`)
      .expect(400);
    expect(body.errors[0].path).to.equal('/query/color');
  });

  it('should validate a response against the shared file', async () => {
    const { body } = await request(app)
      .get(`${app.basePath}/items?color=blue`)
      .expect(500);
    expect(body.message).to.contain("must have required property 'name'");
  });

  it('should keep references that are already encoded', () => {
    const $ref = '#/paths/~1items~1%7Bcolor%7D/get/parameters/0/schema';
    expect(encodeLocalRefs({ $ref })).to.deep.equal({ $ref });
  });
});
