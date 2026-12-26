import * as path from 'path';
import { expect } from 'chai';
import * as request from 'supertest';
import * as OpenApiValidator from '../src';
import { createApp } from './common/app';
import { AppWithServer } from './common/app.common';
import { OpenApiValidatorOpts } from '../src/framework/types';

const apiSpec = path.join('test', 'resources', '1105.yaml');
const apiSpec31 = path.join('test', 'resources', '1105.3.1.yaml');

async function createItemsApp(
  opts: Partial<OpenApiValidatorOpts>,
  spec = apiSpec,
): Promise<AppWithServer> {
  return createApp(
    { apiSpec: spec, validateResponses: true, ...opts },
    3005,
    (app) => {
      app.post(`${app.basePath}/items`, (req, res) => {
        res.json(req.body);
      });
      app.get(`${app.basePath}/items/echo`, (req, res) => {
        res.json({ price: Number(req.query.price) });
      });
      app.post(`${app.basePath}/orders`, (req, res) => {
        res.json(req.body);
      });
      app.use((err, req, res, next) => {
        res.status(err.status ?? 500).json({
          message: err.message,
          errors: err.errors,
        });
      });
    },
    false,
  );
}

describe('#1105 - multipleOfPrecision', () => {
  describe('when multipleOfPrecision is set', () => {
    let app: AppWithServer;

    before(async () => {
      app = await createItemsApp({ multipleOfPrecision: 6 });
    });

    after(() => app.server.close());

    it('should accept a fractional multiple in the request body', async () =>
      request(app)
        .post(`${app.basePath}/items`)
        .send({ price: 2.34 })
        .expect(200)
        .then((r) => expect(r.body).to.deep.equal({ price: 2.34 })));

    it('should accept other fractional multiples that fail in floating point', async () => {
      // Each of these divided by 0.01 is not an exact integer in IEEE 754.
      for (const price of [0.07, 1.15, 4.35, 19.99, 1234.56]) {
        await request(app)
          .post(`${app.basePath}/items`)
          .send({ price })
          .expect(200);
      }
    });

    it('should apply a tolerance of 1e-6 to the quotient', async () => {
      // 234.0000005 is within 1e-6 of 234, 234.000005 is not.
      await request(app)
        .post(`${app.basePath}/items`)
        .send({ price: 2.340000005 })
        .expect(200);
      await request(app)
        .post(`${app.basePath}/items`)
        .send({ price: 2.34000005 })
        .expect(400);
    });

    it('should accept a fractional multiple in a discriminated oneOf', async () => {
      await request(app)
        .post(`${app.basePath}/orders`)
        .send({ kind: 'card', price: 2.34 })
        .expect(200);
      await request(app)
        .post(`${app.basePath}/orders`)
        .send({ kind: 'card', price: 2.345 })
        .expect(400);
    });

    it('should accept a fractional multiple in a query parameter', async () =>
      request(app)
        .post(`${app.basePath}/items`)
        .query({ step: '0.3' })
        .send({ price: 1 })
        .expect(200));

    it('should accept a fractional multiple in the response body', async () =>
      request(app)
        .get(`${app.basePath}/items/echo`)
        .query({ price: '2.34' })
        .expect(200)
        .then((r) => expect(r.body).to.deep.equal({ price: 2.34 })));

    it('should reject a value that is not a multiple in the request body', async () =>
      request(app)
        .post(`${app.basePath}/items`)
        .send({ price: 2.345 })
        .expect(400)
        .then((r) => {
          expect(r.body.errors).to.have.lengthOf(1);
          expect(r.body.errors[0].path).to.equal('/body/price');
          expect(r.body.errors[0].errorCode).to.equal(
            'multipleOf.openapi.validation',
          );
        }));

    it('should reject a value that is not a multiple in a query parameter', async () =>
      request(app)
        .post(`${app.basePath}/items`)
        .query({ step: '0.35' })
        .send({ price: 1 })
        .expect(400)
        .then((r) => {
          expect(r.body.errors[0].path).to.equal('/query/step');
          expect(r.body.errors[0].errorCode).to.equal(
            'multipleOf.openapi.validation',
          );
        }));

    it('should reject a value that is not a multiple in the response body', async () =>
      request(app)
        .get(`${app.basePath}/items/echo`)
        .query({ price: '2.345' })
        .expect(500)
        .then((r) => expect(r.body.message).to.contain('multiple of 0.01')));

    it('should keep checking integer divisors', async () => {
      await request(app)
        .post(`${app.basePath}/items`)
        .send({ price: 1, quantity: 15 })
        .expect(200);
      await request(app)
        .post(`${app.basePath}/items`)
        .send({ price: 1, quantity: 12 })
        .expect(400)
        .then((r) => {
          expect(r.body.errors[0].path).to.equal('/body/quantity');
          expect(r.body.errors[0].errorCode).to.equal(
            'multipleOf.openapi.validation',
          );
        });
    });
  });

  describe('when multipleOfPrecision is set with an OpenAPI 3.1 spec', () => {
    let app: AppWithServer;

    before(async () => {
      app = await createItemsApp({ multipleOfPrecision: 6 }, apiSpec31);
    });

    after(() => app.server.close());

    it('should accept fractional multiples in requests and responses', async () => {
      await request(app)
        .post(`${app.basePath}/items`)
        .query({ step: '0.3' })
        .send({ price: 2.34 })
        .expect(200);
      await request(app)
        .get(`${app.basePath}/items/echo`)
        .query({ price: '2.34' })
        .expect(200);
      await request(app)
        .post(`${app.basePath}/orders`)
        .send({ kind: 'card', price: 2.34 })
        .expect(200);
      await request(app)
        .post(`${app.basePath}/items`)
        .send({ price: 2.345 })
        .expect(400);
    });
  });

  describe('when multipleOfPrecision is omitted', () => {
    let app: AppWithServer;

    before(async () => {
      app = await createItemsApp({});
    });

    after(() => app.server.close());

    it('should keep the exact floating point check for the request body', async () =>
      request(app)
        .post(`${app.basePath}/items`)
        .send({ price: 2.34 })
        .expect(400)
        .then((r) => {
          expect(r.body.errors[0].path).to.equal('/body/price');
          expect(r.body.errors[0].errorCode).to.equal(
            'multipleOf.openapi.validation',
          );
        }));

    it('should keep the exact floating point check for query parameters', async () =>
      request(app)
        .post(`${app.basePath}/items`)
        .query({ step: '0.3' })
        .send({ price: 1 })
        .expect(400));

    it('should keep the exact floating point check for the response body', async () =>
      request(app)
        .get(`${app.basePath}/items/echo`)
        .query({ price: '2.34' })
        .expect(500));

    it('should accept multiples that are exact in floating point', async () =>
      request(app)
        .post(`${app.basePath}/items`)
        .query({ step: '0.5' })
        .send({ price: 2.5, quantity: 10 })
        .expect(200));
  });

  describe('when multipleOfPrecision is 0', () => {
    let app: AppWithServer;

    before(async () => {
      app = await createItemsApp({ multipleOfPrecision: 0 });
    });

    after(() => app.server.close());

    it('should behave as if the option were omitted', async () =>
      request(app)
        .post(`${app.basePath}/items`)
        .send({ price: 2.34 })
        .expect(400));
  });

  describe('when multipleOfPrecision is null', () => {
    let app: AppWithServer;

    before(async () => {
      app = await createItemsApp({
        multipleOfPrecision: null as unknown as number,
      });
    });

    after(() => app.server.close());

    it('should behave as if the option were omitted', async () =>
      request(app)
        .post(`${app.basePath}/items`)
        .send({ price: 2.34 })
        .expect(400));
  });

  describe('when multipleOfPrecision is the largest safe integer', () => {
    let app: AppWithServer;

    before(async () => {
      // The largest value the validator accepts. Ajv writes it into
      // generated code as `1e-<precision>`, which here is 0.
      app = await createItemsApp({
        multipleOfPrecision: Number.MAX_SAFE_INTEGER,
      });
    });

    after(() => app.server.close());

    it('should compile and keep an exact check', async () => {
      // 1e19 / 0.01 is 1e21. The check without the option uses parseInt,
      // which reads 1e21 as 1 and rejects it. With the option it passes.
      await request(app)
        .post(`${app.basePath}/items`)
        .send({ price: 1e19 })
        .expect(200);
      await request(app)
        .post(`${app.basePath}/items`)
        .send({ price: 2.5 })
        .expect(200);
      await request(app)
        .post(`${app.basePath}/items`)
        .send({ price: 2.34 })
        .expect(400)
        .then((r) =>
          expect(r.body.errors[0].errorCode).to.equal(
            'multipleOf.openapi.validation',
          ),
        );
    });
  });

  describe('when multipleOfPrecision is not a non-negative safe integer', () => {
    for (const value of [
      2.5,
      -1,
      Number.NaN,
      Infinity,
      Number.MAX_SAFE_INTEGER + 1,
      1e21,
      '6',
    ]) {
      it(`should throw on ${typeof value === 'string' ? `'${value}'` : String(value)}`, () => {
        expect(() =>
          OpenApiValidator.middleware({
            apiSpec,
            multipleOfPrecision: value as number,
          }),
        ).to.throw(
          'multipleOfPrecision must be an integer from 0 to Number.MAX_SAFE_INTEGER',
        );
      });
    }
  });
});
