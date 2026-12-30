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

  it('returns undefined for mutable bodies and a validated copy for frozen bodies with mutating options', () => {
    const v = new ResponseValidator(cloneDeep(apiSpec), {
      formats: { 'date-time': true },
      strict: false,
      removeAdditional: true,
      coerceTypes: true,
    });
    const responses = petsResponseSchema();
    const validators = v._getOrBuildValidator(fakeReq, responses);

    const mutableBody = [{ id: 1, name: 'spot', tag: 'dog' }];
    expect(
      v._validate({
        validators,
        body: mutableBody,
        statusCode: 200,
        path: '/some-path',
        accepts: [],
      }),
    ).to.equal(undefined);

    const frozenItem = Object.freeze({ id: '7', name: 'rex', tag: 'dog' });
    const frozenBody = Object.freeze([frozenItem]);
    const validated = v._validate({
      validators,
      body: frozenBody,
      statusCode: 200,
      path: '/some-path',
      accepts: [],
    });
    expect(validated).to.deep.equal([{ id: 7, name: 'rex', tag: 'dog' }]);
    expect(frozenItem.id).to.equal('7');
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
