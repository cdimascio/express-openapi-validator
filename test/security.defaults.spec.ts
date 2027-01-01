import * as path from 'path';
import * as express from 'express';
import { expect } from 'chai';
import * as request from 'supertest';
import * as OpenApiValidator from '../src';
import { createApp } from './common/app';
import { AppWithServer } from './common/app.common';

describe('security.defaults', () => {
  let app: AppWithServer;
  let basePath: string | null = null;

  before(async () => {
    const apiSpec = path.join('test', 'resources', 'security.yaml');
    app = await createApp({ apiSpec }, 3005);
    basePath = app.basePath;

    app.use(
      `${basePath}`,
      express
        .Router()
        .get(`/api_key`, (req, res) => {
          res.json({ logged_in: true });
        })
        .get(`/cookie_auth`, (req, res) => {
          res.json({ logged_in: true });
        })
        .get(`/bearer`, (req, res) => {
          res.json({ logged_in: true });
        })
        .get(`/basic`, (req, res) => {
          res.json({ logged_in: true });
        })
        .get('/no_security', (req, res) => {
          res.json({ logged_in: true });
        })
        .get('/multi_auth', (req, res) => {
          res.json({ logged_in: true });
        }),
    );
  });

  after(() => {
    app.server.close();
  });

  it('should return 200 if no security', async () =>
    request(app).get(`${basePath}/no_security`).expect(200));

  it('should skip validation, even if auth header is missing for basic auth', async () => {
    return request(app)
      .get(`${basePath}/basic`)
      .expect(401)
      .then((r) => {
        expect(r.body)
          .to.have.property('message')
          .that.equals('Authorization header required');
      });
  });

  it('should skip security validation, even if auth header is missing for bearer auth', async () => {
    return request(app)
      .get(`${basePath}/bearer`)
      .expect(401)
      .then((r) => {
        expect(r.body)
          .to.have.property('message')
          .that.equals('Authorization header required');
      });
  });

  it('should return 401 if cookie auth property is missing', async () => {
    return request(app)
      .get(`${basePath}/cookie_auth`)
      .expect(401)
      .then((r) => {
        expect(r.body)
          .to.have.property('message')
          .that.equals("cookie 'JSESSIONID' required");
      });
  });

  it('Should return 200 WHEN one of multiple security rules is met GIVEN a request with apiKey and bearer token', () => {
    return request(app)
      .get(`${basePath}/multi_auth`)
      .set({
        Authorization: 'Bearer rawww',
        'X-API-Key': 'hello world',
      })
      .expect(200);
  });

  it('Should return 200 WHEN one of multiple security rules is met GIVEN a request with cookie and basic auth', () => {
    return request(app)
      .get(`${basePath}/multi_auth`)
      .set({
        Authorization: 'Basic ZGVtbzpwQDU1dzByZA==',
        Cookie: 'JSESSIONID=dwdwdwdwd',
      })
      .expect(200);
  });

  it('Should return 401 WHEN none of multiple security rules is met GIVEN a request with only cookie auth', () => {
    return request(app)
      .get(`${basePath}/multi_auth`)
      .set({
        Cookie: 'JSESSIONID=dwdwdwdwd',
      })
      .expect(401);
  });
});

describe('security.defaults without cookie-parser', () => {
  let app: express.Express;

  before(() => {
    // Without cookie-parser, req.cookies and req.signedCookies are undefined
    app = express();
    app.use(
      OpenApiValidator.middleware({
        apiSpec: path.join('test', 'resources', 'security.yaml'),
      }),
    );
    app.get('/v1/cookie_auth', (req, res) => {
      res.json({ logged_in: true });
    });
    app.use((err, req, res, next) => {
      res.status(err.status ?? 500).json({ message: err.message });
    });
  });

  for (const [description, cookie] of [
    ['the cookie is present', 'theme=dark; JSESSIONID=dwdwdwdwd=='],
    ['the value starts with an equals sign', 'JSESSIONID==abc'],
    ['the value is quoted', 'JSESSIONID="abc"'],
    ['the first of two cookies has a value', 'JSESSIONID=abc; JSESSIONID='],
  ]) {
    it(`should return 200 if ${description}`, async () =>
      request(app).get('/v1/cookie_auth').set('Cookie', cookie).expect(200));
  }

  for (const [description, cookie] of [
    ['there are no cookies', undefined],
    [
      'only similar cookies are present',
      'XJSESSIONID=a; JSESSIONIDX=b; c=JSESSIONID',
    ],
    ['the cookie is empty', 'JSESSIONID=; theme=dark'],
    ['the cookie is an empty quoted string', 'JSESSIONID=""'],
    ['the first of two cookies is empty', 'JSESSIONID=; JSESSIONID=abc'],
    ['the cookie has no equals sign', 'JSESSIONID'],
  ]) {
    it(`should return 401 if ${description}`, async () =>
      request(app)
        .get('/v1/cookie_auth')
        .set(cookie ? { Cookie: cookie } : {})
        .expect(401)
        .then((r) => {
          expect(r.body)
            .to.have.property('message')
            .that.equals("cookie 'JSESSIONID' required");
        }));
  }
});
