import * as express from 'express';
import * as request from 'supertest';
import { expect } from 'chai';
import { middleware } from '../src';

describe('Query parameters with bracket notation (#1115)', () => {
  const app = express();
  const nestedQuery = {
    in: 'query',
    style: 'deepObject',
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        age: { type: 'integer' },
      },
    },
  } as const;

  app.set('env', 'test');
  // Use the Express 5 default on both Express 4 and 5.
  app.set('query parser', 'simple');
  app.use(
    middleware({
      apiSpec: {
        openapi: '3.0.0',
        info: { title: 'Test', version: '1.0.0' },
        paths: {
          '/test': {
            get: {
              parameters: [
                {
                  name: 'filter[name]',
                  in: 'query',
                  schema: { type: 'string' },
                },
                { name: 'user', ...nestedQuery },
                { name: 'simple', in: 'query', schema: { type: 'string' } },
              ],
              responses: { 200: { description: 'OK' } },
            },
          },
          '/nested': {
            get: {
              parameters: [{ name: 'filter', ...nestedQuery }],
              responses: { 200: { description: 'OK' } },
            },
          },
        },
      },
    }),
  );
  app.get(['/test', '/nested'], (req, res) => {
    res.json(req.query);
  });

  it('preserves a literal bracketed name declared in the spec', async () => {
    const res = await request(app).get('/test?filter[name]=test').expect(200);
    expect(res.body).to.have.property('filter[name]', 'test');
    expect(res.body).not.to.have.property('filter');
  });

  it('parses undeclared bracketed keys as nested fields', async () => {
    const res = await request(app)
      .get('/test?user[name]=John&user[age]=30')
      .expect(200);
    expect(res.body).to.deep.equal({ user: { name: 'John', age: 30 } });
  });

  it('interprets the same key according to each operation', async () => {
    const literal = await request(app)
      .get('/test?filter[name]=John')
      .expect(200);
    expect(literal.body).to.have.property('filter[name]', 'John');

    const nested = await request(app)
      .get('/nested?filter[name]=John')
      .expect(200);
    expect(nested.body).to.deep.equal({ filter: { name: 'John' } });
  });

  it('handles literal and nested fields in the same request', async () => {
    const res = await request(app)
      .get('/test?filter%5Bname%5D=test&user[age]=30')
      .expect(200);
    expect(res.body).to.deep.equal({
      'filter[name]': 'test',
      user: { age: 30 },
    });
  });

  it('leaves names without brackets unchanged', async () => {
    const res = await request(app).get('/test?simple=value').expect(200);
    expect(res.body).to.have.property('simple', 'value');
  });

  it('still rejects unknown fields under the same prefix', async () => {
    await request(app).get('/test?filter[other]=test').expect(400);
  });
});
