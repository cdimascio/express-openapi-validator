import * as path from 'path';
import { expect } from 'chai';
import * as express from 'express';
import * as request from 'supertest';
import { createApp } from './common/app';
import { PendingConversions } from '../src/framework/ajv';
import { middleware } from '../src';
import { OpenAPIV3 } from '../src/framework/types';

import { date, dateTime } from '../src/framework/base.serdes';

const apiSpecPath = path.join('test', 'resources', 'serdes.yaml');

class ObjectID {
  id: string;

  constructor(id: string = "5fdefd13a6640bb5fb5fa925") {
    this.id = id;
  }

  toString() {
    return this.id;
  }

}

class BadDate extends Date {
  public toISOString(): string {
    return "oh no a bad iso date";
  }
}

function toSummary(title, value) {
  return {
    [title]: {
      value: value?.toISOString?.() || value?.toString(),
      typeof: typeof value
    }
  }
}

describe('serdes', () => {
  let app = null;

  before(async () => {
    // set up express app
    app = await createApp(
      {
        apiSpec: apiSpecPath,
        validateRequests: {
          coerceTypes: true
        },
        validateResponses: {
          coerceTypes: true
        },
        serDes: [
          date,
          dateTime,
          {
            format: "mongo-objectid",
            deserialize: (s) => new ObjectID(s),
            serialize: (o) => o.toString(),
          },
        ],
        unknownFormats: ['string-list'],
      },
      3005,
      (app) => {
        app.get([`${app.basePath}/users/:id`], (req, res) => {
          if (typeof req.params.id !== 'object') {
            throw new Error("Should be deserialized to ObjectId object");
          }
          let date = new Date("2020-12-20T07:28:19.213Z");
          res.json({
            id: req.params.id,
            creationDateTime: date,
            creationDate: date,
            shortOrLong: 'a',
            summary: {
              ...toSummary('req.query.date-time-from-inline', req.query['date-time-from-inline']),
              ...toSummary('req.query.date-time-from-schema', req.query['date-time-from-schema']),
            },
            dates: ['date-times', 'date-times-csv'].map((name) =>
              (req.query[name] as any)?.map((d) => d instanceof Date && d.toISOString()),
            ),
          });
        });
        app.post([`${app.basePath}/users`], (req, res) => {
          if (typeof req.body.id !== 'object') {
            throw new Error("Should be deserialized to ObjectId object");
          }
          if (typeof req.body.creationDate !== 'object' || !(req.body.creationDate instanceof Date)) {
            throw new Error("Should be deserialized to Date object");
          }
          if (typeof req.body.creationDateTime !== 'object' || !(req.body.creationDateTime instanceof Date)) {
            throw new Error("Should be deserialized to Date object");
          }
          if (typeof req.body.creationDateTimeInline !== 'object' || !(req.body.creationDateTimeInline instanceof Date)) {
            throw new Error("Should be deserialized to Date object");
          }
          res.json({
            ...req.body,
            summary: Object.entries(req.body).reduce((acc, [k, v]) => Object.assign(acc, toSummary(k, v)), {})
          });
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
    return app
  });

  after(() => {
    app.server.close();
  });

  it('should control BAD id format and throw an error', async () =>
    request(app)
      .get(`${app.basePath}/users/1234`)
      .expect(400)
      .then((r) => {
        expect(r.body.message).to.equal('request/params/id must match pattern "^[0-9a-fA-F]{24}$"');
      }));

  it('should control GOOD id format and get a response in expected format', async () =>
    request(app)
      .get(`${app.basePath}/users/5fdefd13a6640bb5fb5fa925?date-time-from-inline=2019-11-20T01%3A11%3A54.930Z&date-time-from-schema=2020-11-20T01%3A11%3A54.930Z`)
      .expect(200)
      .then((r) => {
        expect(r.body.id).to.equal('5fdefd13a6640bb5fb5fa925');
        expect(r.body.creationDate).to.equal('2020-12-20');
        expect(r.body.creationDateTime).to.equal("2020-12-20T07:28:19.213Z");
        expect(r.body.summary['req.query.date-time-from-schema'].value).to.equal("2020-11-20T01:11:54.930Z");
        expect(r.body.summary['req.query.date-time-from-schema'].typeof).to.equal("object");
        expect(r.body.summary['req.query.date-time-from-inline'].value).to.equal("2019-11-20T01:11:54.930Z");
        expect(r.body.summary['req.query.date-time-from-inline'].typeof).to.equal("object");
      }));

  it('should deserialize the items of array query parameters', async () => {
    const dates = ['2019-11-20T01:11:54.930Z', '2020-11-20T01:11:54.930Z'];
    const [first, second] = dates.map(encodeURIComponent);
    const r = await request(app)
      .get(`${app.basePath}/users/5fdefd13a6640bb5fb5fa925?date-times=${first}&date-times=${second}&date-times-csv=${first},${second}`)
      .expect(200);
    expect(r.body.dates).to.deep.equal([dates, dates]);
  });

  it('should reject an array query parameter with a badly formatted item', async () =>
    request(app)
      .get(`${app.basePath}/users/5fdefd13a6640bb5fb5fa925?date-times=nope`)
      .expect(400)
      .then((r) => {
        expect(r.body.message).to.equal('request/query/date-times/0 must match format "date-time"');
      }));

  it('should POST also works with deserialize on request then serialize en response', async () =>
    request(app)
      .post(`${app.basePath}/users`)
      .send({
        id: '5fdefd13a6640bb5fb5fa925',
        creationDateTime: '2020-12-20T07:28:19.213Z',
        creationDateTimeInline: '2019-11-21T07:24:19.213Z',
        creationDate: '2020-12-20',
        shortOrLong: 'ab',
      })
      .set('Content-Type', 'application/json')
      .expect(200)
      .then((r) => {
        expect(r.body.id).to.equal('5fdefd13a6640bb5fb5fa925');
        expect(r.body.creationDate).to.equal('2020-12-20');
        expect(r.body.creationDateTime).to.equal("2020-12-20T07:28:19.213Z");
        expect(r.body.summary['creationDate'].value).to.equal('2020-12-20T00:00:00.000Z');
        expect(r.body.summary['creationDate'].typeof).to.equal('object');
        expect(r.body.summary['creationDateTime'].value).to.equal('2020-12-20T07:28:19.213Z');
        expect(r.body.summary['creationDateTime'].typeof).to.equal('object');
        expect(r.body.summary['creationDateTimeInline'].value).to.equal('2019-11-21T07:24:19.213Z');
        expect(r.body.summary['creationDateTimeInline'].typeof).to.equal('object');
      }));

  it('should POST throw error on invalid schema ObjectId', async () =>
    request(app)
      .post(`${app.basePath}/users`)
      .send({
        id: '5fdefd13a6640bb5fb5fa',
        creationDateTime: '2020-12-20T07:28:19.213Z',
        creationDate: '2020-12-20',
        shortOrLong: 'abcd',
      })
      .set('Content-Type', 'application/json')
      .expect(400)
      .then((r) => {
        expect(r.body.message).to.equal('request/body/id must match pattern "^[0-9a-fA-F]{24}$"');
      }));

  it('should POST throw error on invalid schema Date', async () =>
    request(app)
      .post(`${app.basePath}/users`)
      .send({
        id: '5fdefd13a6640bb5fb5fa925',
        creationDateTime: '2020-12-20T07:28:19.213Z',
        creationDate: '2020-1f-20'
      })
      .set('Content-Type', 'application/json')
      .expect(400)
      .then((r) => {
        expect(r.body.message).to.equal('request/body/creationDate must match format "date"');
      }));

  it('should enforce anyOf validations', async () =>
    request(app)
      .post(`${app.basePath}/users`)
      .send({
        id: '5fdefd13a6640bb5fb5fa925',
        creationDateTime: '2020-12-20T07:28:19.213Z',
        creationDate: '2020-12-20',
        shortOrLong: 'abc',
      })
      .set('Content-Type', 'application/json')
      .expect(400)
      .then((r) => {
        expect(r.body.message).to.equal(
          [
            'request/body/shortOrLong must NOT have more than 2 characters',
            'request/body/shortOrLong must NOT have fewer than 4 characters',
            'request/body/shortOrLong must match a schema in anyOf',
          ].join(', '),
        );
      }));
});



describe('serdes serialize response components only', () => {
  let app = null;

  before(async () => {
    // set up express app
    app = await createApp(
      {
        apiSpec: apiSpecPath,
        validateRequests: {
          coerceTypes: true
        },
        validateResponses: {
          coerceTypes: true
        },
        serDes: [
          date.serializer,
          dateTime.serializer,
          {
            format: "mongo-objectid",
            serialize: (o) => o.toString(),
          },
        ],
        unknownFormats: ['mongo-objectid', 'string-list'],
      },
      3005,
      (app) => {
        app.get([`${app.basePath}/users/:id`], (req, res) => {
          if (typeof req.params.id !== 'string') {
            throw new Error("Should be not be deserialized to ObjectId object");
          }
          let date = new Date("2020-12-20T07:28:19.213Z");
          let result = {
            id: new ObjectID(req.params.id),
            creationDateTime: date,
            creationDate: undefined,
            shortOrLong: 'a',
          };
          if (req.query.baddateresponse === 'functionNotExists') {
            result.creationDate = new ObjectID();
          }
          else if (req.query.baddateresponse === 'functionBadFormat') {
            result.creationDate = new BadDate();
          }
          else {
            result.creationDate = date;
          }
          res.json(result);
        });
        app.post([`${app.basePath}/users`], (req, res) => {
          if (typeof req.body.id !== 'string') {
            throw new Error("Should NOT be deserialized to ObjectId object");
          }
          if (typeof req.body.creationDate !== 'string') {
            throw new Error("Should NTO be deserialized to Date object");
          }
          if (typeof req.body.creationDateTime !== 'string') {
            throw new Error("Should NOT be deserialized to Date object");
          }
          req.body.id = new ObjectID(req.body.id);
          req.body.creationDateTime = new Date(req.body.creationDateTime);
          // We let creationDate as String and it should also work (either in Date Object ou String 'date' format)
          res.json(req.body);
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
    return app
  });

  after(() => {
    app.server.close();
  });

  it('should control BAD id format and throw an error', async () =>
    request(app)
      .get(`${app.basePath}/users/1234`)
      .expect(400)
      .then((r) => {
        expect(r.body.message).to.equal('request/params/id must match pattern "^[0-9a-fA-F]{24}$"');
      }));

  it('should control GOOD id format and get a response in expected format', async () =>
    request(app)
      .get(`${app.basePath}/users/5fdefd13a6640bb5fb5fa925`)
      .expect(200)
      .then((r) => {
        expect(r.body.id).to.equal('5fdefd13a6640bb5fb5fa925');
        expect(r.body.creationDate).to.equal('2020-12-20');
        expect(r.body.creationDateTime).to.equal("2020-12-20T07:28:19.213Z");
      }));

  it('should POST also works with deserialize on request then serialize en response', async () =>
    request(app)
      .post(`${app.basePath}/users`)
      .send({
        id: '5fdefd13a6640bb5fb5fa925',
        creationDateTime: '2020-12-20T07:28:19.213Z',
        creationDate: '2020-12-20'
      })
      .set('Content-Type', 'application/json')
      .expect(200)
      .then((r) => {
        expect(r.body.id).to.equal('5fdefd13a6640bb5fb5fa925');
        expect(r.body.creationDate).to.equal('2020-12-20');
        expect(r.body.creationDateTime).to.equal("2020-12-20T07:28:19.213Z");
      }));

  it('should POST throw error on invalid schema ObjectId', async () =>
    request(app)
      .post(`${app.basePath}/users`)
      .send({
        id: '5fdefd13a6640bb5fb5fa',
        creationDateTime: '2020-12-20T07:28:19.213Z',
        creationDate: '2020-12-20'
      })
      .set('Content-Type', 'application/json')
      .expect(400)
      .then((r) => {
        expect(r.body.message).to.equal('request/body/id must match pattern "^[0-9a-fA-F]{24}$"');
      }));

  it('should POST throw error on invalid schema Date', async () =>
    request(app)
      .post(`${app.basePath}/users`)
      .send({
        id: '5fdefd13a6640bb5fb5fa925',
        creationDateTime: '2020-12-20T07:28:19.213Z',
        creationDate: '2020-1f-20'
      })
      .set('Content-Type', 'application/json')
      .expect(400)
      .then((r) => {
        expect(r.body.message).to.equal('request/body/creationDate must match format "date"');
      }));

  it('should throw error 500 on invalid object type instead of Date expected', async () =>
    request(app)
      .get(`${app.basePath}/users/5fdefd13a6640bb5fb5fa925`)
      .query({ baddateresponse: 'functionNotExists' })
      .expect(500)
      .then((r) => {
        expect(r.body.message).to.equal(
          '/response/creationDate format is invalid',
        );
      }));

  it('should enforce anyOf validations', async () =>
    request(app)
      .post(`${app.basePath}/users`)
      .send({
        id: '5fdefd13a6640bb5fb5fa925',
        creationDateTime: '2020-12-20T07:28:19.213Z',
        creationDate: '2020-12-20',
        shortOrLong: 'abc',
      })
      .set('Content-Type', 'application/json')
      .expect(400)
      .then((r) => {
        expect(r.body.message).to.equal(
          [
            'request/body/shortOrLong must NOT have more than 2 characters',
            'request/body/shortOrLong must NOT have fewer than 4 characters',
            'request/body/shortOrLong must match a schema in anyOf',
          ].join(', '),
        );
      }));

  /*
  FIXME Manage format validation after serialize ? I can serialize using a working serialize method but that respond a bad format
  it('should throw error 500 on an object that serialize to a bad string format', async () =>

    request(app)
      .get(`${app.basePath}/users/5fdefd13a6640bb5fb5fa925`)
      .query({baddateresponse : 'functionBadFormat'})
      .expect(200)
      .then((r) => {
        expect(r.body.message).to.equal('Something saying that date is not date-time format');
      }));

   */

});

describe('serdes with array type string-list', () => {
  let app = null;

  before(async () => {
    // set up express app
    app = await createApp(
      {
        apiSpec: apiSpecPath,
        validateRequests: {
          coerceTypes: true
        },
        validateResponses: {
          coerceTypes: true
        },
        serDes: [
          date,
          dateTime,
          {
            format: "mongo-objectid",
            deserialize: (s) => new ObjectID(s),
            serialize: (o) => o.toString(),
          },
          {
            format: 'string-list',
            deserialize: (s): string[] => s.split(',').map(s => s.trim()),
            serialize: (o): string => (o as string[]).join(','),
          },
        ],
      },
      3005,
      (app) => {
        app.get([`${app.basePath}/users/{:id}`], (req, res) => {
          if (typeof req.params.id !== 'object') {
            throw new Error("Should be deserialized to ObjectId object");
          }
          let date = new Date("2020-12-20T07:28:19.213Z");
          res.json({
            id: req.params.id,
            tags: ['aa', 'bb', 'cc'],
            creationDateTime: date,
            creationDate: date
          });
        });
        app.post([`${app.basePath}/users`], (req, res) => {
          if (typeof req.body.id !== 'object') {
            throw new Error("Should be deserialized to ObjectId object");
          }
          if (!Array.isArray(req.body.tags)) {
            throw new Error("Should be deserialized to an Array object");
          }
          if (typeof req.body.creationDate !== 'object' || !(req.body.creationDate instanceof Date)) {
            throw new Error("Should be deserialized to Date object");
          }
          if (typeof req.body.creationDateTime !== 'object' || !(req.body.creationDateTime instanceof Date)) {
            throw new Error("Should be deserialized to Date object");
          }
          res.json(req.body);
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
    return app
  });

  after(() => {
    app.server.close();
  });

  it('should control BAD id format and throw an error', async () =>
    request(app)
      .get(`${app.basePath}/users/1234`)
      .expect(400)
      .then((r) => {
        expect(r.body.message).to.equal('request/params/id must match pattern "^[0-9a-fA-F]{24}$"');
      }));

  it('should control GOOD id format and get a response in expected format', async () => {
    request(app)
      .get(`${app.basePath}/users/5fdefd13a6640bb5fb5fa925`)
      .expect(200)
      .then((r) => {
        expect(r.body.id).to.equal('5fdefd13a6640bb5fb5fa925');
        expect(r.body.creationDate).to.equal('2020-12-20');
        expect(r.body.creationDateTime).to.equal("2020-12-20T07:28:19.213Z");
        expect(r.body.tags).to.equal('aa,bb,cc');
      })
  });


  it('should POST also works with deserialize on request then serialize en response', async () =>
    request(app)
      .post(`${app.basePath}/users`)
      .send({
        id: '5fdefd13a6640bb5fb5fa925',
        tags: 'aa,bb,cc',
        creationDateTime: '2020-12-20T07:28:19.213Z',
        creationDate: '2020-12-20',
        shortOrLong: 'abcdef',
      })
      .set('Content-Type', 'application/json')
      .expect(200)
      .then((r) => {
        expect(r.body.id).to.equal('5fdefd13a6640bb5fb5fa925');
        expect(r.body.creationDate).to.equal('2020-12-20');
        expect(r.body.creationDateTime).to.equal("2020-12-20T07:28:19.213Z");
        expect(r.body.tags).to.equal('aa,bb,cc');
      }));

  it('should POST throw error on invalid schema ObjectId', async () =>
    request(app)
      .post(`${app.basePath}/users`)
      .send({
        id: '5fdefd13a6640bb5fb5fa',
        tags: 'aa,bb,cc',
        creationDateTime: '2020-12-20T07:28:19.213Z',
        creationDate: '2020-12-20'
      })
      .set('Content-Type', 'application/json')
      .expect(400)
      .then((r) => {
        expect(r.body.message).to.equal('request/body/id must match pattern "^[0-9a-fA-F]{24}$"');
      }));

  it('should POST throw error on invalid schema Date', async () =>
    request(app)
      .post(`${app.basePath}/users`)
      .send({
        id: '5fdefd13a6640bb5fb5fa925',
        tags: 'aa,bb,cc',
        creationDateTime: '2020-12-20T07:28:19.213Z',
        creationDate: '2020-1f-20'
      })
      .set('Content-Type', 'application/json')
      .expect(400)
      .then((r) => {
        expect(r.body.message).to.equal('request/body/creationDate must match format "date"');
      }));

  it('should POST throw error for deserialize on request of non-string format', async () =>
    request(app)
      .post(`${app.basePath}/users`)
      .send({
        id: '5fdefd13a6640bb5fb5fa925',
        tags: ['aa', 'bb', 'cc'],
        creationDateTime: '2020-12-20T07:28:19.213Z',
        creationDate: '2020-12-20'
      })
      .set('Content-Type', 'application/json')
      .expect(400)
      .then((r) => {
        expect(r.body.message).to.equal('request/body/tags must be string');
      }));

  it('should enforce anyOf validations', async () =>
    request(app)
      .post(`${app.basePath}/users`)
      .send({
        id: '5fdefd13a6640bb5fb5fa925',
        creationDateTime: '2020-12-20T07:28:19.213Z',
        creationDate: '2020-12-20',
        shortOrLong: 'abc',
      })
      .set('Content-Type', 'application/json')
      .expect(400)
      .then((r) => {
        expect(r.body.message).to.equal(
          [
            'request/body/shortOrLong must NOT have more than 2 characters',
            'request/body/shortOrLong must NOT have fewer than 4 characters',
            'request/body/shortOrLong must match a schema in anyOf',
          ].join(', '),
        );
      }));
});

describe('serdes array parameter constraints', () => {
  const item = { type: 'string', format: 'date-time' };
  const dates = { type: 'array', items: item };
  // The first two strings are the same instant.
  const [utc, offset, later] = [
    '2020-01-01T00:00:00Z',
    '2020-01-01T01:00:00+01:00',
    '2021-01-01T00:00:00Z',
  ];

  function client(
    openapi: string,
    schema: object,
    referenced = false,
    validateRequests = {},
    unrelated = false,
  ) {
    const $ref = '#/components/schemas/Dates';
    const apiSpec = {
      openapi,
      info: { title: 'Array parameters', version: '1' },
      paths: {
        '/items': {
          get: {
            parameters: [
              { name: 'q', in: 'query', schema: referenced ? { $ref } : schema },
              ...(unrelated
                ? [{ name: 'other', in: 'query', schema: { ...dates, uniqueItems: true } }]
                : []),
            ],
            responses: { 200: { description: 'OK' } },
          },
        },
      },
      components: { schemas: referenced ? { Dates: schema } : {} },
    };
    const app = express();
    app.use(
      middleware({
        apiSpec: apiSpec as unknown as OpenAPIV3.DocumentV3,
        serDes: [
          dateTime,
          { format: 'suffix', deserialize: (s) => s + '!' },
          { format: 'trim', deserialize: (s) => s.trim() },
          { format: 'upper', deserialize: (s) => s.toUpperCase() },
          {
            format: 'padded',
            deserialize: (s) => {
              if (s === s.trim()) throw new Error('expected padding');
              return s;
            },
          },
        ],
        validateRequests,
      }),
    );
    app.get('/items', (req, res) => {
      const { q, other } = req.query as any;
      if (other) {
        res.json({ q, other });
        return;
      }
      res.json(
        Array.isArray(q)
          ? q.map((d) => (d instanceof Date ? d.toISOString() : d))
          : q,
      );
    });
    app.use(((err, _req, res, _next) => {
      res.status(err.status || 500).send(err.message);
    }) as express.ErrorRequestHandler);
    return (q: string | string[], extra: { other?: string[] } = {}) =>
      request(app).get('/items').query({ q, ...extra });
  }

  for (const openapi of ['3.0.3', '3.1.0']) {
    for (const referenced of [false, true]) {
      const kind = `${referenced ? 'a referenced' : 'an inline'} array in ${openapi}`;

      it(`evaluates uniqueItems on the original strings of ${kind}`, async () => {
        const get = client(openapi, { ...dates, uniqueItems: true }, referenced);
        const instant = '2020-01-01T00:00:00.000Z';
        await get([utc, offset]).expect(200, [instant, instant]);
        await get([utc, utc]).expect(400, /must NOT have duplicate items/);
        await get([utc, 'nope']).expect(400, /q\/1 must match format/);
      });

      it(`checks every allOf member on the original strings of ${kind}`, async () => {
        const items = { allOf: [item, { type: 'string', maxLength: 20 }] };
        const get = client(openapi, { type: 'array', items }, referenced);
        await get([utc, later]).expect(200, [
          '2020-01-01T00:00:00.000Z',
          '2021-01-01T00:00:00.000Z',
        ]);
        await get([utc, offset]).expect(400, /more than 20 characters/);
      });
    }
  }

  for (const referenced of [false, true]) {
    it(`evaluates contains on the original strings of ${referenced ? 'a referenced' : 'an inline'} array`, async () => {
      const contains = { type: 'string', pattern: '^2021' };
      const get = client('3.1.0', { ...dates, contains }, referenced);
      await get([utc, later]).expect(200, [
        '2020-01-01T00:00:00.000Z',
        '2021-01-01T00:00:00.000Z',
      ]);
      await get([utc, offset]).expect(400, /must contain at least 1 valid item/);
    });
  }

  for (const openapi of ['3.0.3', '3.1.0']) {
    for (const referenced of [false, true]) {
      // An unrelated parameter must not decide how the others are validated.
      for (const unrelated of [false, true]) {
        const kind = `${referenced ? 'a referenced' : 'an inline'} schema in ${openapi}${unrelated ? ' next to a uniqueItems array' : ''}`;
        const connect = (schema: object) =>
          client(openapi, schema, referenced, {}, unrelated);
        const plain = { type: 'string' };
        const nineties = {
          allOf: [item, { type: 'string', pattern: '^1999' }],
        };
        const old = '1999-01-01T00:00:00Z';

        it(`checks every oneOf alternative on the original value of ${kind}`, async () => {
          const oneOf = [item, plain];
          await connect({ type: 'array', items: { oneOf } })([utc, later])
            .expect(400, /q\/0 must match exactly one schema in oneOf/);
          await connect({ oneOf: [dates, { type: 'array', items: plain }] })([utc, later])
            .expect(400, /q must match exactly one schema in oneOf/);
          await connect({ oneOf })(utc)
            .expect(400, /q must match exactly one schema in oneOf/);
          await connect({ type: 'array', items: { oneOf: [item, { type: 'string', maxLength: 3 }] } })([utc, 'abc'])
            .expect(200, ['2020-01-01T00:00:00.000Z', 'abc']);
        });

        it(`discards the conversions of a failed anyOf alternative of ${kind}`, async () => {
          const anyOf = [nineties, plain];
          await connect({ type: 'array', items: { anyOf } })([utc, old])
            .expect(200, [utc, '1999-01-01T00:00:00.000Z']);
          // The first item converts before the second one fails.
          await connect({
            anyOf: anyOf.map((items) => ({ type: 'array', items })),
          })([old, utc]).expect(200, [old, utc]);
          await connect({ anyOf })(utc).expect(200, JSON.stringify(utc));
        });
      }
    }
  }

  for (const openapi of ['3.0.3', '3.1.0']) {
    const trim = { type: 'string', format: 'trim' };
    const upper = { type: 'string', format: 'upper' };
    const padded = { type: 'string', format: 'padded' };

    it(`chains allOf deserializers while validating the original input in ${openapi}`, async () => {
      const schema = { allOf: [trim, { ...upper, pattern: '^ ' }] };
      await client(openapi, schema)(' foo ').expect(200, JSON.stringify('FOO'));
      await client(openapi, schema)('foo').expect(400, /must match pattern/);
      await client(openapi, { type: 'array', items: schema }, true)(
        [' foo ', ' bar '],
      ).expect(200, ['FOO', 'BAR']);
    });

    it(`restores the previous conversion after a failed branch in ${openapi}`, async () => {
      const schema = {
        allOf: [
          trim,
          { anyOf: [{ allOf: [upper, { pattern: '^x' }] }, { type: 'string' }] },
          { type: 'string', format: 'suffix' },
        ],
      };
      await client(openapi, schema)(' foo ').expect(200, JSON.stringify('foo!'));
    });

    it(`keeps identical indices in different array parameters separate in ${openapi}`, async () => {
      const schema = { type: 'array', items: { allOf: [trim, upper] } };
      const get = client(openapi, schema, false, {}, true);
      await get([' a ', ' b '], { other: [utc, later] }).expect(200, {
        q: ['A', 'B'],
        other: [new Date(utc).toISOString(), new Date(later).toISOString()],
      });
    });

    it(`rolls back only the failed array item branch in ${openapi}`, async () => {
      const items = {
        allOf: [
          trim,
          { anyOf: [{ allOf: [upper, { pattern: '^ x' }] }, { type: 'string' }] },
          { type: 'string', format: 'suffix' },
        ],
      };
      await client(openapi, { type: 'array', items })([' x ', ' y ', ' xx '])
        .expect(200, ['X!', 'y!', 'XX!']);
    });

    it(`keeps oneOf deserializers independent in ${openapi}`, async () => {
      await client(openapi, { oneOf: [trim, padded] })(' foo ')
        .expect(400, /must match exactly one schema/);
    });

    it(`preserves an outer allOf conversion inside oneOf in ${openapi}`, async () => {
      const schema = { allOf: [trim, { oneOf: [padded, upper] }] };
      await client(openapi, schema)(' foo ').expect(200, JSON.stringify('FOO'));
    });

    it(`preserves non-string conversion results in ${openapi}`, async () => {
      await client(openapi, { allOf: [item, upper] })(utc)
        .expect(200, JSON.stringify(new Date(utc)));
    });

    it(`reports errors from chained deserializers in ${openapi}`, async () => {
      await client(openapi, { allOf: [trim, padded] })(' foo ')
        .expect(400, /expected padding/);
    });
  }

  it('preserves holes and removed items in nested sparse arrays', () => {
    // Query serialization cannot represent a hole. Exercise the queue directly.
    const pending = new PendingConversions();
    const rows = [[' a '], [' b ']];
    rows[1][10000] = ' c ';
    const convert = (row: number, index: number) => {
      const ctx = {
        instancePath: `/query/rows/${row}/${index}`,
        parentData: rows[row],
        parentDataProperty: index,
        rootData: { query: { rows } },
        dynamicAnchors: {},
      };
      pending.convert(ctx, rows[row][index], { deserialize: (s) => s.trim() });
    };
    convert(1, 10000);
    convert(0, 0);
    convert(1, 0);
    delete rows[0][0];
    pending.apply();
    expect(0 in rows[0]).to.equal(false);
    expect(Object.keys(rows[1])).to.deep.equal(['0', '10000']);
    expect(rows[1][0]).to.equal('b');
    expect(rows[1][10000]).to.equal('c');
  });

  it('rejects an item matching both oneOf branches', async () => {
    const get = client('3.0.3', {
      type: 'array',
      items: { oneOf: [item, { type: 'string' }] },
    });
    await get([utc]).expect(400, /must match exactly one schema in oneOf/);
  });

  it('discards conversions from a failed anyOf branch', async () => {
    const get = client('3.0.3', {
      type: 'array',
      items: {
        anyOf: [
          { allOf: [item, { type: 'string', pattern: '^1999' }] },
          { type: 'string' },
        ],
      },
    });
    await get([utc]).expect(200, [utc]);
  });

  it('does not restore a property dropped by removeAdditional', async () => {
    const get = client(
      '3.0.3',
      {
        allOf: [
          { type: 'object', properties: { at: item, dates } },
          {
            type: 'object',
            properties: { name: { type: 'string' } },
            additionalProperties: false,
          },
        ],
      },
      false,
      { removeAdditional: true },
    );
    await get(JSON.stringify({ at: utc, name: 'n' })).expect(200, { name: 'n' });
  });
});

describe('frozen response serialization (#834)', () => {
  const createFrozenApp = (
    handler: express.RequestHandler,
    validateResponses: boolean | { removeAdditional?: boolean } = true,
  ) => {
    const testApp = express();
    testApp.use(
      middleware({
        validateResponses,
        serDes: [
          date,
          dateTime,
          {
            format: 'mongo-objectid',
            deserialize: (s) => new ObjectID(s),
            serialize: (o) => o.toString(),
          },
        ],
        apiSpec: {
          openapi: '3.0.3',
          info: { title: 'Frozen response test', version: '1.0.0' },
          paths: {
            '/frozen': {
              get: {
                responses: {
                  '200': {
                    description: 'OK',
                    content: {
                      'application/json': {
                        schema: {
                          type: 'object',
                          additionalProperties: false,
                          properties: {
                            id: { type: 'string', format: 'mongo-objectid' },
                            createdAt: { type: 'string', format: 'date-time' },
                            createdDate: { type: 'string', format: 'date' },
                            secret: { type: 'string', writeOnly: true },
                            nested: {
                              type: 'array',
                              items: {
                                type: 'object',
                                properties: {
                                  updatedAt: { type: 'string', format: 'date-time' },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    );
    testApp.get('/frozen', handler);
    testApp.use((err, req, res, next) => {
      res.status(err.status ?? 500).json({
        message: err.message,
        errors: err.errors,
      });
    });
    return testApp;
  };

  it('serializes and validates top-level and nested frozen response objects', async () => {
    const d = new Date('2020-12-20T07:28:19.213Z');
    const id = Object.freeze(new ObjectID('5fdefd13a6640bb5fb5fa925'));
    const nestedItem = Object.freeze({ updatedAt: d });
    const body = Object.freeze({
      id,
      createdAt: d,
      createdDate: d,
      nested: Object.freeze([nestedItem]),
    });
    const testApp = createFrozenApp((req, res) => {
      res.json(body);
    });

    const res = await request(testApp).get('/frozen').expect(200);
    expect(res.body).to.deep.equal({
      id: '5fdefd13a6640bb5fb5fa925',
      createdAt: '2020-12-20T07:28:19.213Z',
      createdDate: '2020-12-20',
      nested: [{ updatedAt: '2020-12-20T07:28:19.213Z' }],
    });
    expect(Object.isFrozen(body)).to.equal(true);
    expect(body.createdDate).to.equal(d);
    expect(nestedItem.updatedAt).to.equal(d);
  });

  it('serializes mutable outer properties alongside frozen nested items', async () => {
    const d = new Date('2020-12-20T07:28:19.213Z');
    const testApp = createFrozenApp((req, res) => {
      res.json({
        id: new ObjectID('5fdefd13a6640bb5fb5fa925'),
        createdAt: d,
        nested: [Object.freeze({ updatedAt: d })],
      });
    });

    const res = await request(testApp).get('/frozen').expect(200);
    expect(res.body).to.deep.equal({
      id: '5fdefd13a6640bb5fb5fa925',
      createdAt: '2020-12-20T07:28:19.213Z',
      nested: [{ updatedAt: '2020-12-20T07:28:19.213Z' }],
    });
  });

  it('handles frozen response bodies with removeAdditional and writeOnly', async () => {
    const d = new Date('2020-12-20T07:28:19.213Z');
    const testApp = createFrozenApp(
      (req, res) => {
        const body = Object.freeze({
          id: new ObjectID('5fdefd13a6640bb5fb5fa925'),
          createdAt: d,
          secret: 'top-secret',
          extra: 'drop-me',
        });
        res.json(body);
      },
      { removeAdditional: true },
    );

    const res = await request(testApp).get('/frozen').expect(200);
    expect(res.body).to.deep.equal({
      id: '5fdefd13a6640bb5fb5fa925',
      createdAt: '2020-12-20T07:28:19.213Z',
    });
  });

  it('handles non-writable properties defined via Object.defineProperty', async () => {
    const d = new Date('2020-12-20T07:28:19.213Z');
    const body: Record<string, unknown> = {};
    Object.defineProperty(body, 'createdAt', {
      value: d,
      writable: false,
      enumerable: true,
      configurable: false,
    });
    const testApp = createFrozenApp((req, res) => {
      res.json(body);
    });

    const res = await request(testApp).get('/frozen').expect(200);
    expect(res.body).to.deep.equal({
      createdAt: '2020-12-20T07:28:19.213Z',
    });

    const hidden: Record<string, unknown> = {
      createdDate: d,
    };
    Object.defineProperty(hidden, 'createdAt', {
      value: d,
      writable: false,
      enumerable: false,
      configurable: false,
    });
    const hiddenApp = createFrozenApp((req, res) => {
      res.json(hidden);
    });

    const hiddenRes = await request(hiddenApp).get('/frozen').expect(200);
    expect(hiddenRes.body).to.deep.equal({
      createdDate: '2020-12-20',
    });
  });

  it('still reports serializer and format failures on frozen objects', async () => {
    const throwingApp = createFrozenApp((req, res) => {
      res.json(Object.freeze({ createdAt: 123 }));
    });
    const r1 = await request(throwingApp).get('/frozen').expect(500);
    expect(r1.body.message).to.equal('/response/createdAt format is invalid');

    const badFormatApp = createFrozenApp((req, res) => {
      res.json(Object.freeze({ createdAt: new BadDate() }));
    });
    const r2 = await request(badFormatApp).get('/frozen').expect(500);
    expect(r2.body.message).to.equal(
      '/response/createdAt must match format "date-time"',
    );
  });

  it('preserves Symbol and #private fields on custom instances inside frozen responses', async () => {
    const symId = Symbol('id');
    class CustomId {
      #secretPrefix = 'id:';
      constructor(val: string) {
        this[symId] = val;
      }
      toString() {
        return `${this.#secretPrefix}${this[symId]}`;
      }
    }

    const d = new Date('2020-12-20T07:28:19.213Z');
    const testApp = createFrozenApp((req, res) => {
      res.json(
        Object.freeze({
          id: Object.freeze(new CustomId('abc')),
          createdAt: d,
        }),
      );
    });

    const res = await request(testApp).get('/frozen').expect(200);
    expect(res.body).to.deep.equal({
      id: 'id:abc',
      createdAt: '2020-12-20T07:28:19.213Z',
    });
  });

  it('handles getters returning frozen objects, prototype getters, and frozen prototypes', async () => {
    const d = new Date('2020-12-20T07:28:19.213Z');

    const getterApp = createFrozenApp((req, res) => {
      let cached = Object.freeze([{ updatedAt: d }]);
      res.json({
        get nested() {
          return cached;
        },
        set nested(v) {
          cached = v;
        },
      });
    });
    const r1 = await request(getterApp).get('/frozen').expect(200);
    expect(r1.body.nested).to.deep.equal([
      { updatedAt: '2020-12-20T07:28:19.213Z' },
    ]);

    const protoApp = createFrozenApp((req, res) => {
      const derived = Object.create(Object.freeze({ createdAt: d }));
      res.json(derived);
    });
    const r2 = await request(protoApp).get('/frozen').expect(200);
    expect(r2.body).to.deep.equal({
      createdAt: '2020-12-20T07:28:19.213Z',
    });

    class ProtoGetter {
      private _d!: Date;
      constructor(val: Date) {
        Object.defineProperty(this, '_d', { value: val, enumerable: false });
      }
      get createdAt() {
        return this._d;
      }
      toJSON() {
        return { createdAt: this._d.toISOString() };
      }
    }
    const classGetterApp = createFrozenApp((req, res) => {
      res.json(new ProtoGetter(d));
    });
    const r3 = await request(classGetterApp).get('/frozen').expect(200);
    expect(r3.body).to.deep.equal({
      createdAt: '2020-12-20T07:28:19.213Z',
    });
  });

  it('applies removeAdditional and coerceTypes to frozen bodies without throwing keywords', async () => {
    const testApp = express();
    testApp.use(
      middleware({
        validateResponses: {
          removeAdditional: true,
          coerceTypes: true,
        },
        apiSpec: {
          openapi: '3.0.3',
          info: { title: 'Frozen ajv opts', version: '1.0.0' },
          paths: {
            '/strict': {
              get: {
                responses: {
                  '200': {
                    description: 'OK',
                    content: {
                      'application/json': {
                        schema: {
                          type: 'object',
                          additionalProperties: false,
                          properties: {
                            count: { type: 'integer' },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    );
    testApp.get('/strict', (req, res) => {
      res.json(Object.freeze({ count: '42', extra: 'drop' }));
    });

    const res = await request(testApp).get('/strict').expect(200);
    expect(res.body).to.deep.equal({ count: 42 });
  });
});
