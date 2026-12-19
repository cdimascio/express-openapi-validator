import * as path from 'path';
import { formats } from '../src/framework/ajv/formats';
import { expect } from 'chai';
import * as request from 'supertest';
import { createApp } from './common/app';
import { AppWithServer } from './common/app.common';

const apiSpecPath = path.join('test', 'resources', 'formats.yaml');

describe('path params', () => {
  let app: AppWithServer;

  before(async () => {
    // set up express app
    app = await createApp(
      {
        apiSpec: apiSpecPath,
        formats: [
          {
            name: 'three-digits',
            type: 'number',
            validate: (v) => /^[0-9]{3}$/.test(v.toString()),
          },
          {
            name: 'three-letters',
            type: 'string',
            validate: (v) => /^[A-Za-z]{3}$/.test(v),
          },
        ],
      },
      3005,
      (app) => {
        app.get(`${app.basePath}/fees`, (req, res) => {
          res.json([req.query]);
        });
        app.all(`${app.basePath}/formats/1`, (req, res) => {
          res.json([req.query]);
        });
        app.use((err, req, res, next) => {
          res.status(err.status ?? 500).json({
            message: err.message,
            code: err.status ?? 500,
          });
        });
      },
      false,
    );
    return app;
  });

  after(() => {
    app.server.close();
  });

  it('should handle float type with negative', async () =>
    request(app)
      .get(`${app.basePath}/fees`)
      .query({
        id: 10,
        amount: -10.0,
      })
      .expect(200)
      .then((r) => {
        const body = r.body;
        expect(body[0]).to.have.property('amount').that.equals(-10.0);
      }));

  it('should handle float type with 0 value', async () =>
    request(app)
      .get(`${app.basePath}/fees`)
      .query({
        id: 10,
        amount: -0.0,
      })
      .expect(200)
      .then((r) => {
        const body = r.body;
        expect(body[0]).to.have.property('amount').that.equals(0.0);
      }));

  it('should handle float type with positive value', async () =>
    request(app)
      .get(`${app.basePath}/fees`)
      .query({
        id: 10,
        amount: 10.0,
      })
      .expect(200)
      .then((r) => {
        const body = r.body;
        expect(body[0]).to.have.property('amount').that.equals(10.0);
      }));

  // TODO test fails - bug fix me
  it('should require the query parameter number_id has 3 digits', async () =>
    request(app)
      .get(`${app.basePath}/formats/1`)
      .query({
        number_id: 3342,
      })
      .expect(400)
      .then((r) => {
        const body = r.body;
        expect(body.message).to.contain('three-digits');
      }));

  it('should require the query parameter string_id has 3 letters', async () =>
    request(app)
      .get(`${app.basePath}/formats/1`)
      .query({
        string_id: 123,
      })
      .expect(400)
      .then((r) => {
        const body = r.body;
        expect(body.message).to.contain('three-letters');
      }));

  it('should require the query parameter string_id has 3 letters', async () =>
    request(app)
      .post(`${app.basePath}/formats/1`)
      .send({
        string_id: '12',
      })
      .expect(400)
      .then((r) => {
        const body = r.body;
        expect(body.message).to.contain('three-letters');
      }));

  it('should return success if the query parameter string_id has 3 letters', async () =>
    request(app)
      .post(`${app.basePath}/formats/1`)
      .send({
        string_id: 'abc',
      })
      .expect(200));
});

describe('built-in formats', () => {
  it('checks signed int32 boundaries and rejects fractions', () => {
    const { validate } = formats.int32;
    for (const value of [-2147483648, 0, 2147483647]) {
      expect(validate(value)).to.be.true;
    }
    for (const value of [-2147483649, 0.5, 2147483648]) {
      expect(validate(value)).to.be.false;
    }
  });

  it('checks int64 values that JavaScript numbers can represent exactly', () => {
    const { validate } = formats.int64;
    expect(validate(-(2 ** 63))).to.be.true;
    expect(validate(2 ** 62)).to.be.true;
    for (const value of [-(2 ** 64), 2 ** 64, 1.5]) {
      expect(validate(value)).to.be.false;
    }
  });

  it('accepts zero and both signs of the float32 normal range', () => {
    const { validate } = formats.float;
    expect(validate(0)).to.be.true;
    for (const sign of [-1, 1]) {
      expect(validate(sign * 1.1754943508222875e-38)).to.be.true;
      expect(validate(sign * 3.4028234663852886e38)).to.be.true;
      expect(validate(sign * 3.5e38)).to.be.false;
    }
  });

  it('checks base64 length, alphabet and padding for byte strings', () => {
    expect(formats.byte('YQ==')).to.be.true;
    expect(formats.byte('YQ=')).to.be.false;
    expect(formats.byte('YQ!=')).to.be.false;
    expect(formats.byte('Y=Q=')).to.be.false;
  });
});
