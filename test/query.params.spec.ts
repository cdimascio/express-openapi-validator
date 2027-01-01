import * as path from 'path';
import * as express from 'express';
import { expect } from 'chai';
import * as request from 'supertest';
import * as OpenApiValidator from '../src';
import { createApp } from './common/app';
import * as packageJson from '../package.json';
import { AppWithServer } from './common/app.common';

describe(packageJson.name, () => {
  const apiSpec = path.join('test', 'resources', 'query.params.yaml');
  let app: AppWithServer;

  before(async () => {
    // Set up the express app
    app = await createApp({ apiSpec }, 3005, (app) =>
      app.use(
        `${app.basePath}`,
        express
          .Router()
          .post(`/pets/nullable`, (req, res) => {
            res.json(req.body);
          })
          .get(`/no_reserved`, (req, res) => {
            res.json(req.body);
          })
          .get(`/no_query_params`, (req, res) => {
            res.json({ complete: true });
          })
          .get(`/allow_reserved`, (req, res) => {
            res.json(req.body);
          })
          .get(`/allow_reserved/array_no_explode`, (req, res) => {
            res.json({ query: req.query });
          })
          .get(`/no_explode`, (req, res) => {
            res.json({ query: req.query });
          })
          .get(`/no_explode/delimiters`, (req, res) => {
            res.json({ query: req.query });
          })
          .get(`/default_explode/delimiters`, (req, res) => {
            res.json({ query: req.query });
          })
          .get(`/no_explode/required`, (req, res) => {
            res.json({ query: req.query });
          })
          .get(`/unknown_query_params/allow`, (req, res) => {
            res.json({ complete: true });
          }),
      ),
    );
  });

  after(() => {
    app.server.close();
  });

  it('should pass if known query params are specified', async () =>
    request(app)
      .get(`${app.basePath}/pets`)
      .query({
        name: 'max',
        tags: 'one,two,three',
        limit: 10,
        breed: 'german_shepherd',
        owner_name: 'carmine',
      })
      .expect(200));

  it('should reject any query param when endpoint declares none', async () =>
    request(app)
      .get(`${app.basePath}/no_query_params`)
      .query({
        name: 'max',
      })
      .expect(400)
      .then((r) => {
        expect(r.body.errors).to.be.an('array');
      }));

  it('should return 200 if no query params are supplied', async () =>
    request(app)
      .get(`${app.basePath}/no_query_params`)
      .expect(200)
      .then((r) => {
        expect(r.body.complete).to.equal(true);
      }));

  it('should fail if unknown query param is specified', async () =>
    request(app)
      .get(`${app.basePath}/pets`)
      .query({
        name: 'max',
        tags: 'one,two,three',
        limit: 10,
        breed: 'german_shepherd',
        owner_name: 'carmine',
        unknown_prop: 'test',
      })
      .expect(400)
      .then((r) => {
        expect(r.body.errors).to.be.an('array');
      }));

  it('should return 200 if operation overrides x-eov-allow-unknown-query-parameters=true', async () =>
    request(app)
      .get(`${app.basePath}/unknown_query_params/allow`)
      .query({
        value: 'foobar',
        unknown_prop: 'test',
      })
      .expect(200));

  it('should not allow empty query param value', async () =>
    request(app)
      .get(`${app.basePath}/pets`)
      .query({
        name: 'max',
        tags: 'one,two,three',
        limit: 10,
        breed: '',
        owner_name: 'carmine',
      })
      .expect(400)
      .then((r) => {
        expect(r.body)
          .to.have.property('message')
          .that.equals("Empty value found for query parameter 'breed'");
        expect(r.body.errors).to.be.an('array').with.length(1);
        expect(r.body.errors[0]).to.deep.equal({
          path: '/query/breed',
          message: "Empty value found for query parameter 'breed'",
          errorCode: 'empty.openapi.validation',
        });
      }));

  it('should allow empty query param value with allowEmptyValue: true', async () =>
    request(app)
      .get(`${app.basePath}/pets`)
      .query({
        name: '',
        tags: 'one,two,three',
        limit: 10,
        breed: 'german_shepherd',
        owner_name: 'carmine',
      })
      .expect(200));

  it("should succeed when query param 'name' has empty value and sets allowEmptyValue: true", async () =>
    request(app)
      .get(
        `${app.basePath}/pets?name=&tags=one&limit=10&breed=german_shepherd&owner_name=carmine`,
      )
      .expect(200));

  it('should not allow reserved characters', async () =>
    request(app)
      .get(`${app.basePath}/no_reserved?value=ThisHas$ReservedChars!`)
      .expect(400)
      .then((r) => {
        const body = r.body;
        expect(body.message).equals(
          "Parameter 'value' must be url encoded. Its value may not contain reserved characters.",
        );
      }));

  it('should may allow reserved characters when allowedReserved: true', async () =>
    request(app)
      .get(`${app.basePath}/allow_reserved?value=ThisHas$ReservedChars!`)
      .expect(200));

  it('should treat a valueless `explode: false` query param like an empty value', async () => {
    const bare = await request(app).get(`${app.basePath}/no_explode?tags`);
    const empty = await request(app).get(`${app.basePath}/no_explode?tags=`);
    expect(bare.status).to.not.equal(500);
    expect(bare.status).to.equal(empty.status);
    expect(bare.body).to.deep.equal(empty.body);
  });

  it('should return 400, not 500, for a valueless required explode: false query param', async () =>
    request(app)
      .get(`${app.basePath}/no_explode/required?tags`)
      .expect(400)
      .then((r) => {
        expect(r.body.errors).to.be.an('array').with.length(1);
        expect(r.body.errors[0].path).to.equal('/query/tags');
      }));

  it('should preserve percent-encoded commas in explode: false array query params', async () =>
    request(app)
      .get(`${app.basePath}/no_explode?tags=a%2Cb,c`)
      .expect(200)
      .then((r) => {
        expect(r.body.query.tags).to.deep.equal(['a,b', 'c']);
      }));

  it('should decode multiple percent-encoded elements in explode: false array query params', async () =>
    request(app)
      .get(`${app.basePath}/no_explode?tags=one%2Ctwo,three%20four,five`)
      .expect(200)
      .then((r) => {
        expect(r.body.query.tags).to.deep.equal([
          'one,two',
          'three four',
          'five',
        ]);
      }));

  it('should decode UTF-8 percent-encoded elements in explode: false array query params', async () =>
    request(app)
      .get(`${app.basePath}/no_explode?tags=caf%C3%A9%2Ctea,milk`)
      .expect(200)
      .then((r) => {
        expect(r.body.query.tags).to.deep.equal(['café,tea', 'milk']);
      }));

  it('should preserve = characters inside explode: false array query params', async () =>
    request(app)
      .get(`${app.basePath}/no_explode?tags=a,b=c`)
      .expect(200)
      .then((r) => {
        expect(r.body.query.tags).to.deep.equal(['a', 'b=c']);
      }));

  it('should preserve ? characters inside explode: false array query params', async () =>
    request(app)
      .get(`${app.basePath}/no_explode?tags=a,b?c`)
      .expect(200)
      .then((r) => {
        expect(r.body.query.tags).to.deep.equal(['a', 'b?c']);
      }));

  it('should preserve =, ?, and percent-encoded commas with allowReserved: true', async () =>
    request(app)
      .get(`${app.basePath}/allow_reserved/array_no_explode?tags=a%2Cb,c=d?e`)
      .expect(200)
      .then((r) => {
        expect(r.body.query.tags).to.deep.equal(['a,b', 'c=d?e']);
      }));

  it('should decode + as space with allowReserved: true on explode: false array query params', async () =>
    request(app)
      .get(`${app.basePath}/allow_reserved/array_no_explode?tags=a+b,c%2Cd`)
      .expect(200)
      .then((r) => {
        expect(r.body.query.tags).to.deep.equal(['a b', 'c,d']);
      }));

  it('should not split on a percent-encoded comma when there is no literal comma', async () =>
    request(app)
      .get(`${app.basePath}/no_explode?tags=a%2cb`)
      .expect(200)
      .then((r) => {
        expect(r.body.query.tags).to.deep.equal(['a,b']);
      }));

  it('should preserve percent-encoded commas when the parameter name is encoded', async () =>
    request(app)
      .get(`${app.basePath}/no_explode?%74ags=a%2Cb,c`)
      .expect(200)
      .then((r) => {
        expect(r.body.query.tags).to.deep.equal(['a,b', 'c']);
      }));

  for (const queryParser of ['simple', 'extended']) {
    it(`should keep the ${queryParser} query parser result for malformed percent escapes`, async () => {
      // Express 4 captures the parser when the first middleware is mounted.
      const parserApp = express();
      parserApp.set('query parser', queryParser);
      parserApp.use(OpenApiValidator.middleware({ apiSpec }));
      parserApp.get('/v1/no_explode', (req, res) => {
        res.json({ query: req.query });
      });

      const r = await request(parserApp)
        .get('/v1/no_explode?tags=a%2Cb%20c%ZZ,caf%C3%A9')
        .expect(200);
      // qs leaves the whole value encoded, querystring decodes what it can
      expect(r.body.query.tags).to.deep.equal(
        queryParser === 'extended'
          ? ['a%2Cb%20c%ZZ', 'caf%C3%A9']
          : ['a,b c%ZZ', 'café'],
      );
    });
  }

  for (const [name, query, expected] of [
    ['spaceDelimited %20', 'spaces=a%20b%2Cc%20d', ['a', 'b,c', 'd']],
    ['pipeDelimited |', 'pipes=a|b%2Cc|d', ['a', 'b,c', 'd']],
    ['pipeDelimited %7C', 'pipes=a%7Cb%2Cc%7Cd', ['a', 'b,c', 'd']],
  ] as [string, string, string[]][]) {
    it(`should split ${name} explode: false array query params`, async () =>
      request(app)
        .get(`${app.basePath}/no_explode/delimiters?${query}`)
        .expect(200)
        .then((r) => {
          expect(r.body.query[query.split('=')[0]]).to.deep.equal(expected);
        }));
  }

  for (const [name, query, expected] of [
    ['split spaceDelimited %20', 'spaces=1%202%203', [1, 2, 3]],
    ['split pipeDelimited |', 'pipes=1|2|3', [1, 2, 3]],
    ['split pipeDelimited %7C', 'pipes=1%7C2%7C3', [1, 2, 3]],
    ['accept repeated spaceDelimited', 'spaces=1&spaces=2', [1, 2]],
    ['accept repeated pipeDelimited', 'pipes=1&pipes=2', [1, 2]],
  ] as [string, string, number[]][]) {
    it(`should ${name} array query params when explode is not set`, async () =>
      request(app)
        .get(`${app.basePath}/default_explode/delimiters?${query}`)
        .expect(200)
        .then((r) => {
          expect(r.body.query[query.split('=')[0]]).to.deep.equal(expected);
        }));
  }

  it('should wrap numeric and boolean items from a custom query parser', async () => {
    const parserApp = express();
    parserApp.set('query parser', (query: string) => {
      const parsed = Object.create(null);
      new URLSearchParams(query).forEach((value, key) => {
        parsed[key] = JSON.parse(value);
      });
      return parsed;
    });
    parserApp.use(OpenApiValidator.middleware({ apiSpec }));
    const route = '/v1/default_explode/delimiters';
    parserApp.get(route, (req, res) => {
      res.json(req.query);
    });

    for (const [number, flag] of [[1, true], [0, false]]) {
      const r = await request(parserApp)
        .get(route)
        .query({
          spaces: number,
          pipes: number,
          space_flags: flag,
          pipe_flags: flag,
        })
        .expect(200);
      expect(r.body).to.deep.equal({
        spaces: [number],
        pipes: [number],
        space_flags: [flag],
        pipe_flags: [flag],
      });
    }
  });

  it('should reject non-finite numbers from a custom query parser', async () => {
    const parserApp = express();
    parserApp.set('query parser', (query: string) => {
      const parsed = Object.create(null);
      new URLSearchParams(query).forEach((value, key) => {
        parsed[key] = Number(value);
      });
      return parsed;
    });
    parserApp.use(OpenApiValidator.middleware({ apiSpec }));
    const route = '/v1/default_explode/delimiters';
    parserApp.get(route, (req, res) => {
      res.json(req.query);
    });

    parserApp.use((err, req, res, next) => {
      res.status(err.status || 500).json(err.errors);
    });

    for (const name of ['space_values', 'pipe_values']) {
      for (const value of ['1e400', '-1e400', 'abc']) {
        const r = await request(parserApp)
          .get(route)
          .query({ [name]: value })
          .expect(400);
        expect(r.body[0].path).to.equal(`/query/${name}`);
      }
    }
  });

  for (const name of ['spaces', 'pipes']) {
    it(`should return 400 for a nested value in ${name} when explode is not set`, async () =>
      request(app)
        .get(`${app.basePath}/default_explode/delimiters?${name}%5Bx%5D=1`)
        .expect(400)
        .then((r) => {
          expect(r.body.errors[0].path).to.equal(`/query/${name}`);
          expect(r.body.errors[0].message).to.equal('must be array');
        }));
  }

  for (const [name, separator] of [
    ['space_strings', '%20'],
    ['pipe_strings', '%7C'],
  ]) {
    it(`should return 400 for an unencoded comma in ${name}`, async () =>
      request(app)
        .get(`${app.basePath}/default_explode/delimiters?${name}=a,b`)
        .expect(400)
        .then((r) => {
          expect(r.body.errors[0].message).to.contain('must be url encoded');
        }));

    it(`should keep an encoded comma inside an item of ${name}`, async () =>
      request(app)
        .get(
          `${app.basePath}/default_explode/delimiters?${name}=a%2Cb${separator}c`,
        )
        .expect(200)
        .then((r) => {
          expect(r.body.query[name]).to.deep.equal(['a,b', 'c']);
        }));
  }

  it('should not split pipeDelimited array query params when explode is true', async () =>
    request(app)
      .get(`${app.basePath}/default_explode/delimiters?exploded=a%7Cb`)
      .expect(200)
      .then((r) => {
        expect(r.body.query.exploded).to.deep.equal(['a|b']);
      }));
});
