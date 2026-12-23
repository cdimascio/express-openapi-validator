import * as express from 'express';
import * as request from 'supertest';
import { middleware } from '../src';

// https://github.com/cdimascio/express-openapi-validator/issues/1089
describe('overlapping routes with different parameter names', () => {
  const pathParam = (name: string, type: 'string' | 'integer' = 'string') => ({
    name,
    in: 'path' as const,
    required: true,
    schema: { type },
  });

  function createApp(paths: Record<string, readonly string[]>) {
    const app = express();
    app.use(
      middleware({
        apiSpec: {
          openapi: '3.0.3',
          info: { title: 'Param names', version: '1.0.0' },
          paths: Object.fromEntries(
            Object.entries(paths).map(([path, names]) => [
              path,
              {
                get: {
                  parameters: names.map((n) =>
                    pathParam(n, n === 'refId' ? 'integer' : 'string'),
                  ),
                  responses: { 200: { description: 'OK' } },
                },
              },
            ]),
          ),
        },
      }),
    );
    app.use((req: any, res) => {
      res.json({ route: req.openapi.openApiRoute, ...req.openapi.pathParams });
    });
    app.use((err, req, res, next) => {
      res.status(err.status || 500).send(err.message);
    });
    return app;
  }

  const download = '/endpoint/{app}/{uuid}/download';
  const generic = '/endpoint/{app}/{refType}/{refId}';

  for (const [label, paths] of [
    [
      'download first',
      { [download]: ['app', 'uuid'], [generic]: ['app', 'refType', 'refId'] },
    ],
    [
      'download last',
      { [generic]: ['app', 'refType', 'refId'], [download]: ['app', 'uuid'] },
    ],
  ] as const) {
    it(`selects the static segment route (${label})`, async () => {
      const app = createApp(paths);
      await request(app)
        .get('/endpoint/myapp/1234/download')
        .expect(200, { route: download, app: 'myapp', uuid: '1234' });
      await request(app).get('/endpoint/myapp/doc/42').expect(200, {
        route: generic,
        app: 'myapp',
        refType: 'doc',
        refId: 42,
      });
      await request(app).get('/endpoint/myapp/doc/abc').expect(400);
    });
  }
});
