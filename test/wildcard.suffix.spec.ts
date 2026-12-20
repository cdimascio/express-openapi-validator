import * as express from 'express';
import * as request from 'supertest';
import { middleware } from '../src';

describe('wildcard path suffixes', () => {
  function operation(...names: string[]) {
    return {
      get: {
        parameters: names.map((name) => ({
          name,
          in: 'path' as const,
          required: true,
          schema: { type: 'string' as const },
        })),
        responses: { 200: { description: 'OK' } },
      },
    };
  }

  function createApp(paths: Record<string, ReturnType<typeof operation>>) {
    const app = express();
    app.use(
      middleware({
        apiSpec: {
          openapi: '3.0.3',
          info: { title: 'Wildcards', version: '1.0.0' },
          paths: { '/health': operation(), ...paths },
        },
      }),
    );
    app.use((req: any, res) => {
      res.json(req.openapi.pathParams);
    });
    app.use((err, req, res, next) => {
      res.status(err.status || 500).send(err.message);
    });
    return app;
  }

  for (const token of ['{file}*', '*file', '{file}(*)']) {
    it(`captures nested paths before ${token}.json on cold and warm requests`, async () => {
      const app = createApp({ [`/files/${token}.json`]: operation('file') });
      await request(app).get('/files/a/b.json').expect(200, { file: 'a/b' });
      await request(app)
        .get('/files/a/b/c.d.e.json/')
        .expect(200, { file: 'a/b/c.d.e' });
      await request(app)
        .get('/files/a%2Fb/c%20d.json')
        .expect(200, { file: 'a/b/c d' });
      await request(app).get('/health').expect(200, {});
    });

    it(`keeps ${token} without a suffix`, async () => {
      const app = createApp({ [`/files/${token}`]: operation('file') });
      await request(app).get('/files/a/b').expect(200, { file: 'a/b' });
    });
  }

  it('requires a nonempty capture and the literal extension', async () => {
    const app = createApp({ '/files/{file}*.json': operation('file') });
    for (const file of ['a/b.txt', 'a/b', '.json', 'a/bXjson']) {
      await request(app)
        .get('/files/' + file)
        .expect(404);
    }
    await request(app).get('/files/a/b.JSON').expect(200, { file: 'a/b' });
    app.enable('case sensitive routing');
    await request(app).get('/files/a/b.JSON').expect(404);
    await request(app).get('/files/a/b.json').expect(200, { file: 'a/b' });
  });

  it('keeps preceding parameters and following segments separate', async () => {
    const app = createApp({
      '/files/{folder}/{file}*.tar.gz': operation('folder', 'file'),
      '/meta/{file}*/metadata': operation('file'),
      '/plain/{folder}/{file}*': operation('folder', 'file'),
    });
    await request(app)
      .get('/files/x/a/b.tar.gz')
      .expect(200, { folder: 'x', file: 'a/b' });
    await request(app).get('/meta/a/b/metadata').expect(200, { file: 'a/b' });
    await request(app)
      .get('/plain/x/a/b')
      .expect(200, { folder: 'x', file: 'a/b' });
  });

  it('preserves a static route overlapping a suffixed wildcard', async () => {
    const app = createApp({
      '/files/{file}*.json': operation('file'),
      '/files/new.json': operation(),
    });
    await request(app).get('/files/new.json').expect(200, {});
    await request(app).get('/files/a/new.json').expect(200, { file: 'a/new' });
  });

  it('keeps undeclared stars and other special characters literal', async () => {
    const app = createApp({
      '/files/*file.json': operation(),
      '/a*b.json': operation(),
      '/a+b': operation(),
      '/items/{id}*meta.json': operation('id'),
      '/docs/{file-id}*.v1+(raw)[x]!:info': operation('file-id'),
    });
    await request(app).get('/health').expect(200, {});
    await request(app).get('/files/*file.json').expect(200, {});
    await request(app).get('/files/a/b.json').expect(404);
    await request(app).get('/a*b.json').expect(200, {});
    await request(app).get('/axb.json').expect(404);
    await request(app).get('/a+b').expect(200, {});
    await request(app).get('/items/42*meta.json').expect(200, { id: '42' });
    await request(app).get('/items/a/bmeta.json').expect(404);
    await request(app)
      .get('/docs/a/b.v1+(raw)[x]!:info')
      .expect(200, { 'file-id': 'a/b' });
  });

  it('keeps ordinary filename parameters ahead of wildcard fallbacks', async () => {
    const app = createApp({
      '/files/{file}*.json': operation('file'),
      '/files/{id}.json': operation('id'),
    });
    await request(app).get('/files/42.json').expect(200, { id: '42' });
    await request(app).get('/files/a/b.json').expect(200, { file: 'a/b' });
  });

  it('does not reuse an existing parameter for a literal filename', async () => {
    const app = createApp({
      '/users/{file}/*file.json': operation('file'),
      '/raw/*file/*file.json': operation('file'),
    });
    await request(app)
      .get('/raw/alice/*file.json')
      .expect(200, { file: 'alice' });
    await request(app).get('/raw/alice/a/b.json').expect(404);
    await request(app)
      .get('/users/alice/*file.json')
      .expect(200, { file: 'alice' });
    await request(app).get('/users/alice/a/b.json').expect(404);
  });

  it('does not mistake a dot inside a wildcard name for an extension', async () => {
    const app = createApp({
      '/files/{file.name}*': operation('file.name'),
      '/files/new': operation(),
    });
    await request(app).get('/files/new').expect(200, { 'file.name': 'new' });
  });

  it('limits legacy unmatched parentheses to whole-segment wildcards', async () => {
    const app = createApp({
      '/left/{file}(*': operation('file'),
      '/right/{file}*)': operation('file'),
      '/literal/{file}(*.json': operation('file'),
    });
    await request(app).get('/left/a/b').expect(200, { file: 'a/b' });
    await request(app).get('/right/a/b').expect(200, { file: 'a/b' });
    await request(app).get('/literal/a/b.json').expect(404);
    await request(app).get('/literal/a(*.json').expect(200, { file: 'a' });
  });
});
