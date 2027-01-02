import * as express from 'express';
import * as path from 'path';
import * as request from 'supertest';
import { expect } from 'chai';
import * as OpenApiValidator from '../src';

describe('#634 - Express response in custom security handlers', () => {
  it('shares res.locals with the route for the current request only', async () => {
    const app = express();
    app.use(OpenApiValidator.middleware({
      apiSpec: path.join('test', 'resources', 'security.yaml'),
      validateSecurity: {
        handlers: {
          ApiKeyAuth: async (req, scopes, schema, res) => {
            expect(scopes).to.deep.equal([]);
            expect(schema.type).to.equal('apiKey');
            expect(res).to.equal(req.res);
            expect(res.locals.label).to.be.undefined;
            res.locals.label = req.get('X-Label');
            return true;
          },
        },
      },
    }));
    app.get('/v1/api_key', (_req, res) => {
      res.json({ label: res.locals.label });
    });

    for (const label of ['Alice', 'Bob']) {
      await request(app).get('/v1/api_key')
        .set('X-API-Key', 'test').set('X-Label', label).expect(200, { label });
    }
  });
});
