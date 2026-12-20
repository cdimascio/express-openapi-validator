// Exercise the published CommonJS entry point with Jest's default loader (#1131).
const { middleware } = require('../../dist');
const express = require('express');
const request = require('supertest');

test.each(['bundle', 'dereference'])('loads a reference in %s mode', async (mode) => {
  const app = express();
  app.use(middleware({
    $refParser: { mode },
    apiSpec: {
      openapi: '3.0.3',
      info: { title: 'Smoke test', version: '1' },
      paths: {
        '/test': {
          get: {
            parameters: [{ $ref: '#/components/parameters/id' }],
            responses: { 200: { description: 'OK' } },
          },
        },
      },
      components: {
        parameters: {
          id: { name: 'id', in: 'query', required: true, schema: { type: 'integer' } },
        },
      },
    },
  }));
  app.use((err, req, res, next) => res.sendStatus(err.status || 500));
  app.get('/test', (req, res) => res.sendStatus(200));
  await request(app).get('/test?id=1').expect(200);
  await request(app).get('/test').expect(400);
});
