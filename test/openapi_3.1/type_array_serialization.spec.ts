import * as request from 'supertest';
import * as express from 'express';
import { join } from 'path';
import { expect } from 'chai';
import { createApp } from '../common/app';
import { AppWithServer } from '../common/app.common';

describe('array type serialization - OpenAPI 3.1', () => {
  let app: AppWithServer;
  const date = new Date('2020-12-20T07:28:19.213Z');

  before(async () => {
    const apiSpec = join(
      'test',
      'openapi_3.1',
      'resources',
      'type_array_serialization.yaml',
    );
    app = await createApp(
      { apiSpec, validateRequests: true, validateResponses: true },
      3005,
      (app) =>
        app.use(
          express.Router()
            .get('/v1/array-of-date-times', (req, res) => {
              res.status(200).json([{ id: 1, created_at: date }]);
            })
            .get('/v1/single-type-array', (req, res) => {
              res.status(200).json([{ id: 1, created_at: date }]);
            })
            .get('/v1/string-type-array', (req, res) => {
              res.status(200).json([{ id: 1, created_at: date }]);
            }),
        ),
    );
  });

  after(() => {
    app.server.close();
  });

  it('should serialize date-time in items when type is an array of types', async () => {
    const r = await request(app).get(`${app.basePath}/array-of-date-times`).expect(200);
    expect(r.body[0].created_at).to.equal('2020-12-20T07:28:19.213Z');
  });

  it('should serialize date-time in items when type is a single-element array', async () => {
    const r = await request(app).get(`${app.basePath}/single-type-array`).expect(200);
    expect(r.body[0].created_at).to.equal('2020-12-20T07:28:19.213Z');
  });

  it('should keep serializing items when type is the string "array"', async () => {
    const r = await request(app).get(`${app.basePath}/string-type-array`).expect(200);
    expect(r.body[0].created_at).to.equal('2020-12-20T07:28:19.213Z');
  });
});
