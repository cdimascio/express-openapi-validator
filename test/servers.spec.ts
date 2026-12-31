import * as path from 'path';
import * as request from 'supertest';
import { createApp } from './common/app';
import * as packageJson from '../package.json';
import { AppWithServer } from './common/app.common';

describe(packageJson.name, () => {
  let app: AppWithServer;

  before(async () => {
    const apiSpec = path.join('test', 'resources', 'servers.1.yaml');
    app = await createApp(
      {
        apiSpec,
      },
      3005,
      (app) => {
        app.get(`/api/v1/petstore/ping`, (req, res) => {
          res.json({ ...req.body });
        });
        app.get(`/api/v2/storeofpets/ping`, (req, res) => {
          res.json({ ...req.body });
        });
        app.get(`/api/v3/petstore/ping`, (req, res) => {
          res.json({ ...req.body });
        });
      },
      true,
    );
  });

  after(() => app.server.close());

  it('should validate server path with version variable, v2 and petstore', async () =>
    request(app).get('/api/v1/petstore/ping').query({}).expect(400));

  it('should validate server path with version variable, v2 and storeofpets', async () =>
    request(app).get('/api/v2/storeofpets/ping').send({}).expect(400));

  it('should skip validation of api path with invalid enum value v3, and valid value petstore', async () =>
    // the validator should not validate routes that do note match one declare in the opeanpi apec
    // in this case, 'v3' is not a valid value for api
    // TODO throw an error instead of ignoring it
    request(app).get('/api/v3/petstore/ping').send({}).expect(200));
});

describe(packageJson.name, () => {
  let app: AppWithServer;

  before(async () => {
    const apiSpec = path.join('test', 'resources', 'servers.2.yaml');
    app = await createApp(
      {
        apiSpec,
      },
      3005,
      (app) => {
        app.get(`/api/v1:petstore/ping`, (req, res) => {
          res.json({ ...req.body });
        });
        app.get(`/api/v2:storeofpets/ping`, (req, res) => {
          res.json({ ...req.body });
        });
        app.get(`/api/v3:petstore/ping`, (req, res) => {
          res.json({ ...req.body });
        });
      },
      true,
    );
  });

  after(() => app.server.close());

  it('should validate server path with version variables, v2 and petstore', async () =>
    request(app).get('/api/v1:petstore/ping').query({}).expect(400));

  it('should validate server path with version variables, v2 and storeofpets', async () =>
    request(app).get('/api/v2:storeofpets/ping').send({}).expect(400));

  it('should skip validation of api path with invalid variable value, v2, and valid variable petstore', async () =>
    // the validator should not validate routes that do note match one declare in the opeanpi apec
    // in this case, 'v3' is not a valid value for api
    // TODO throw an error instead of ignoring it
    request(app).get('/api/v3:petstore/ping').send({}).expect(200));
});

describe(`${packageJson.name} server variables without enum`, () => {
  let app: AppWithServer;

  before(async () => {
    app = await createApp(
      {
        apiSpec: {
          openapi: '3.0.3',
          info: {
            version: '1.0.0',
            title: 'test',
          },
          servers: [
            {
              url: '/api/v0.1/t/{variableName}',
              variables: {
                variableName: {
                  default: 'blocked',
                },
              },
            },
            {
              url: '/api/mixed/{version}:{tenant}',
              variables: {
                version: {
                  default: 'v1',
                  enum: ['v1', 'v2'],
                },
                tenant: {
                  default: 'acme',
                },
              },
            },
            {
              url: '/api/nodefault/{env}',
              variables: {
                env: {
                  default: '',
                },
              },
            },
          ],
          paths: {
            '/ping': {
              get: {
                parameters: [
                  {
                    name: 'id',
                    in: 'query',
                    required: true,
                    schema: {
                      type: 'number',
                    },
                  },
                ],
                responses: {
                  '200': {
                    description: 'response',
                  },
                },
              },
            },
          },
        },
      },
      3005,
      (app) => {
        app.get('/api/v0.1/t/:variableName/ping', (req, res) => {
          res.json({ variableName: req.params.variableName });
        });
        app.get('/api/mixed/v1:other/ping', (req, res) => {
          res.json({ version: 'v1', tenant: 'other' });
        });
        app.get('/api/mixed/v2:other/ping', (req, res) => {
          res.json({ version: 'v2', tenant: 'other' });
        });
        app.get('/api/mixed/v3:other/ping', (req, res) => {
          res.json({ version: 'v3', tenant: 'other' });
        });
        app.get('/api/nodefault/:env/ping', (req, res) => {
          res.json({ env: req.params.env });
        });
      },
      true,
    );
  });

  after(() => app.server.close());

  it('should validate requests using the default server variable value', async () =>
    request(app).get('/api/v0.1/t/blocked/ping').expect(400));

  it('should validate requests using an arbitrary server variable value when enum is omitted', async () =>
    request(app).get('/api/v0.1/t/notBlocked/ping').expect(400));

  it('should allow valid requests using an arbitrary server variable value when enum is omitted', async () =>
    request(app)
      .get('/api/v0.1/t/notBlocked/ping')
      .query({ id: 42 })
      .expect(200, { variableName: 'notBlocked' }));

  it('should return 404 for undocumented paths under a templated server base path', async () =>
    request(app)
      .get('/api/v0.1/t/notBlocked/missing')
      .expect(404)
      .expect((res) => {
        if (res.body.message !== 'not found') {
          throw new Error(`Expected validator 404, got ${JSON.stringify(res.body)}`);
        }
      }));

  it('should validate mixed enum and unconstrained server variables', async () => {
    await request(app).get('/api/mixed/v1:other/ping').expect(400);
    await request(app).get('/api/mixed/v2:other/ping').query({ id: 1 }).expect(200);
    // Enum constraint on version must still be enforced.
    await request(app).get('/api/mixed/v3:other/ping').expect(200);
    await request(app)
      .get('/api/mixed/v1:other/missing')
      .expect(404)
      .expect((res) => {
        if (res.body.message !== 'not found') {
          throw new Error(`Expected validator 404, got ${JSON.stringify(res.body)}`);
        }
      });
  });

  it('should validate server variables with an empty default and no enum', async () =>
    request(app).get('/api/nodefault/staging/ping').expect(400));
});
