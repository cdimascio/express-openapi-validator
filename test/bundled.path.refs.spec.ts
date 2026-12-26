import * as path from 'path';
import { expect } from 'chai';
import * as request from 'supertest';
import { createApp } from './common/app';
import { AppWithServer } from './common/app.common';
import { OpenApiSpecLoader } from '../src/framework/openapi.spec.loader';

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
        app.post(`${app.basePath}/items`, (req, res) => {
          res.json(req.body.template);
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

  it('should pass a literal $ref in a default to the handler unchanged', async () => {
    const { body } = await request(app)
      .post(`${app.basePath}/items`)
      .send({})
      .expect(200);
    expect(body).to.deep.equal({ $ref: '#/paths/~1items~1{color}/get' });
  });

  for (const openapi of ['3.0.3', '3.1.0']) {
    it(`should only encode actual references (${openapi})`, async () => {
      const raw = '#/paths/~1items~1{color}/get/responses/200';
      const encoded = '#/paths/~1items~1%7Bcolor%7D/get/responses/200';
      const literal = () => ({ $ref: raw });
      const content = () => ({
        'application/json': {
          schema: {
            type: 'object',
            default: literal(),
            example: { nested: [literal()] },
            enum: [literal()],
            'x-data': literal(),
            // OpenAPI 3.0 schemas do not have these keywords
            ...(openapi === '3.1.0' && {
              const: literal(),
              examples: [literal()],
            }),
          },
          examples: { one: { value: literal() } },
        },
      });
      const { apiDoc } = await new OpenApiSpecLoader({
        apiDoc: {
          openapi,
          info: { title: 'Literal references', version: '1.0.0' },
          'x-data': literal(),
          paths: {
            '/items/{color}': {
              get: { responses: { '200': { description: 'OK' } } },
            },
            '/items': {
              post: {
                requestBody: { content: content() },
                responses: { '200': { $ref: raw }, '201': { $ref: encoded } },
              },
            },
          },
        } as any,
      }).load();

      const { post } = apiDoc.paths['/items'];
      expect(post.responses).to.deep.equal({
        '200': { $ref: encoded },
        '201': { $ref: encoded },
      });
      expect(post.requestBody['content']).to.deep.equal(content());
      expect(apiDoc['x-data']).to.deep.equal(literal());
    });
  }
});
