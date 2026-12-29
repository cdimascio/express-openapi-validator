import * as path from 'path';
import * as fs from 'fs';
import * as cloneDeep from 'lodash.clonedeep';
import * as jsyaml from 'js-yaml';
import { expect } from 'chai';
import { ResponseValidator } from '../src/middlewares/openapi.response.validator';
import * as packageJson from '../package.json';
import { OpenAPIV3, OpenApiRequest } from '../src/framework/types';

const apiSpecPath = path.join('test', 'resources', 'response.validation.yaml');
const apiSpec = jsyaml.load(fs.readFileSync(apiSpecPath, 'utf8')) as OpenAPIV3.DocumentV3;
const fakeReq: OpenApiRequest = {
  method: 'GET',
  headers: { 'content-type': 'application/json' },
  openapi: { expressRoute: '/api/test' },
} as any;
describe(packageJson.name, () => {
  it('ignores undefined additional response properties but validates defined values', () => {
    const v = new ResponseValidator(cloneDeep(apiSpec), { strict: false, formats: {} });
    const validators = v._getOrBuildValidator(fakeReq, {
      200: {
        description: 'String map',
        content: {
          'application/json': {
            schema: { type: 'object', additionalProperties: { type: 'string' } },
          },
        },
      },
    });
    const validate = (body: object) =>
      v._validate({ validators, body, statusCode: 200, path: '/map', accepts: [] });

    const body = { name: 'Alice', missing: undefined };
    expect(validate(body)).to.deep.equal({ name: 'Alice' });
    expect(body).to.have.own.property('missing');
    expect(() => validate({ missing: undefined, invalid: 42 })).to.throw();
    expect(() => validate({ invalid: null })).to.throw();
  });

  it('should validate the using default (in this case the error object)', async () => {
    const v = new ResponseValidator(cloneDeep(apiSpec), {
        formats: {
            'date-time': true,
        },
        strict: false,
    });
    const responses = petsResponseSchema();
    const validators = v._getOrBuildValidator(fakeReq, responses);

    try {
      expect(
        v._validate({
          validators,
          body: { message: 'some error message', code: 400 },
          statusCode: 400,
          path: '/some-path',
          accepts: [],
        }),
      ).to.not.exist;
    } catch (e) {
      expect(e).to.not.exist;
    }
  });

  it('should throw error when default response is invalid', async () => {
    const v = new ResponseValidator(apiSpec, {
        formats: {
            'date-time': true,
        },
        strict: false,
    });
    const responses = petsResponseSchema();
    const validators = v._getOrBuildValidator(fakeReq, responses);

    try {
      const message = { note: 'bad message type' };
      const code = 400;
      expect(
        v._validate({
          validators,
          body: { message, code },
          statusCode: code,
          path: '/some-path',
          accepts: [],
        }),
      ).to.not.exist;
    } catch (e) {
      expect(e.status).to.equal(500);
      expect(e.errors).to.be.an('array');
      expect(e.errors[0].message).to.equal('must be string');
    }
  });

  it('should return an error if field type is invalid', async () => {
    const v = new ResponseValidator(apiSpec, {
        formats: {
            'date-time': true,
        },
        strict: false,
    });
    const responses = petsResponseSchema();
    const validators = v._getOrBuildValidator(fakeReq, responses);

    try {
      v._validate({
        validators,
        body: [{ id: 'bad-id', name: 'test', tag: 'tag' }],
        statusCode: 200,
        path: '/some-path',
        accepts: [],
      });
    } catch (e) {
      expect(e).to.be.not.null;
      expect(e.message).to.contain('must be integer');
      expect(e.message).to.not.contain('additional properties');
    }

    try {
      v._validate({
        validators,
        body: { id: 1, name: 'test', tag: 'tag' },
        statusCode: 200,
        path: '/some-path',
        accepts: [],
      });
    } catch (e) {
      expect(e).to.be.not.null;
      expect(e.message).to.contain('must be array');
    }

    try {
      v._validate({
        validators,
        body: [{ id: 1, name: [], tag: 'tag' }],
        statusCode: 200,
        path: '/some-path',
        accepts: [],
      });
    } catch (e) {
      expect(e).to.be.not.null;
      expect(e.message).to.contain('must be string');
    }
  });
});
function petsResponseSchema(): OpenAPIV3.ResponsesObject {
  return {
    '200': {
      description: 'pet response',
      content: {
        'application/json': {
          schema: {
            type: 'array',
            items: {
              $ref: '#/components/schemas/Pet',
            },
          },
        },
      },
    },
    '400': {
      description: 'unexpected error',
      content: {
        'application/json': {
          schema: {
            $ref: '#/components/schemas/Error',
          },
        },
      },
    },
  };
}
