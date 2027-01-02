import * as express from 'express';
import * as request from 'supertest';
import { expect } from 'chai';
import * as OpenApiValidator from '../src';
import { ValidateResponseOpts } from '../src/framework/types';

describe('#856 - undefined values in JSON response maps', () => {
  function appFor(body: object, options: ValidateResponseOpts = {}, version = '3.0.3', limits = {}) {
    const app = express();
    const schema = {
      type: 'object',
      ...limits,
      properties: { name: { type: 'string' } },
      additionalProperties: { type: 'string' },
    };
    app.use(OpenApiValidator.middleware({
      apiSpec: {
        openapi: version,
        info: { title: 'Maps', version: '1' },
        paths: {
          '/map': {
            get: {
              responses: {
                200: {
                  description: 'Map',
                  content: { 'application/json': { schema } },
                },
              },
            },
          },
        },
      } as any,
      validateResponses: options,
    }));
    app.get('/map', (_req, res) => { res.json(body); });
    app.use((err, _req, res, _next) => res.status(500).json({ message: err.message }));
    return app;
  }

  for (const version of ['3.0.3', '3.1.0']) {
    it(`omits undefined entries without changing the map (${version})`, async () => {
      const body = Object.freeze({ missing: undefined, city: 'Delhi' });
      await request(appFor(body, {}, version)).get('/map').expect(200, { city: 'Delhi' });
      expect(body).to.have.own.property('missing');
    });

    it(`does not satisfy minProperties with an omitted entry (${version})`, async () => {
      const limits = { minProperties: 1 };
      await request(appFor({ missing: undefined }, {}, version, limits)).get('/map').expect(500);
      await request(appFor({ city: 'Delhi' }, {}, version, limits))
        .get('/map').expect(200, { city: 'Delhi' });
    });

    it(`reads a getter once for validation and once for JSON (${version})`, async () => {
      let reads = 0;
      const body = { get city() { return String(++reads); } };
      await request(appFor(body, {}, version)).get('/map').expect(200, { city: '2' });
      expect(reads).to.equal(2);
    });
  }

  it('keeps a non-enumerable toJSON method on success', async () => {
    const body = { name: 'Alice', missing: undefined };
    Object.defineProperty(body, 'toJSON', {
      value() { return { display: this.name }; },
    });
    await request(appFor(body)).get('/map').expect(200, { display: 'Alice' });
  });

  it('sends only declared fields when removeAdditional is all', async () => {
    const body = { name: 'Alice', extra: 'private', missing: undefined };
    await request(appFor(body, { removeAdditional: 'all' }))
      .get('/map').expect(200, { name: 'Alice' });
    expect(body).not.to.have.own.property('extra');
  });

  it('keeps removals and custom serialization when onError returns', async () => {
    const body = { name: 42, extra: 'private', missing: undefined };
    Object.defineProperty(body, 'toJSON', {
      value() { return { display: this.name, extra: this.extra }; },
    });
    let received: unknown;
    const app = appFor(body, {
      removeAdditional: 'all',
      onError(_err, value) { received = value; },
    });
    await request(app).get('/map').expect(200, { display: 42 });
    expect(received).to.equal(body);
    expect(received).not.to.have.own.property('extra');
  });

  it('preserves coercion and removes failing entries in the same map', async () => {
    const body = Object.assign(Object.create(null), {
      missing: undefined, city: 'Delhi', count: 7, invalid: {},
    });
    const app = appFor(body, { removeAdditional: 'failing', coerceTypes: true });
    await request(app).get('/map').expect(200, { city: 'Delhi', count: '7' });
    expect(body.count).to.equal('7');
    expect(body).not.to.have.own.property('invalid');
  });

  it('still rejects undefined entries on class instances', async () => {
    class Result {
      missing = undefined;
    }
    await request(appFor(new Result())).get('/map').expect(500);
  });

  it('reports a defined invalid value after an undefined one', async () => {
    const body = { missing: undefined, invalid: 42 };
    const res = await request(appFor(body)).get('/map').expect(500);
    expect(res.body.message).to.include('/response/invalid');
  });
});
