import { strict as assert } from 'node:assert';
import { OpenAPIV3, OpenApiRequest } from '../src/framework/types';
import { RequestValidator } from '../src/middlewares/openapi.request.validator';
import { ResponseValidator } from '../src/middlewares/openapi.response.validator';

const options = { formats: {}, strict: false };
const json = 'application/json';
const versioned = 'application/json; version=2';
const object = { schema: { type: 'object' as const } };
const array = {
  schema: { type: 'array' as const, items: { type: 'integer' as const } },
};

for (const openapi of ['3.0.3', '3.1.0'] as const) {
  describe(`validator caches (OpenAPI ${openapi})`, () => {
    function fixture(content?: OpenAPIV3.RequestBodyObject['content']) {
      const operation: OpenAPIV3.OperationObject = {
        requestBody: content && { content, required: false },
        responses: {
          200: {
            description: 'ok',
            content: { [json]: object, 'application/vnd.list+json': array },
          },
          201: { description: 'created', content: { [json]: array } },
        },
      };
      const doc = {
        openapi,
        info: { title: 'Cache', summary: 'Cache tests', version: '1' },
        paths: { '/items': { post: operation } },
        components: {},
        webhooks: {},
      };
      const request = (type?: string, body?: unknown) =>
        ({
          originalUrl: '/items',
          method: 'POST',
          params: {},
          query: {},
          body,
          headers: { 'content-type': type },
          openapi: {
            expressRoute: '/items',
            pathParams: {},
            schema: operation,
          },
        }) as OpenApiRequest;
      const validator = new RequestValidator(doc, options);
      const validate = (type?: string, body?: unknown) => {
        const req = request(type, body);
        let called = false;
        validator.validate(req, null, () => {
          called = true;
        });
        assert.ok(called);
        return req.body;
      };
      return {
        doc,
        operation,
        request,
        validate,
        size: () => validator['middlewareCache'].size,
      };
    }

    it('bounds equivalent headers by declaration and isolates exact versions', () => {
      const { validate, size } = fixture({
        [json]: object,
        [versioned]: array,
      });
      for (let i = 0; i < 250; i++) validate(`${json}; profile=p${i}`, {});
      validate(json, {});
      validate(json + '; charset=UTF-8', {});
      assert.equal(size(), 1);
      validate(versioned, [2]);
      assert.throws(() => validate(versioned, {}), { status: 400 });
      assert.throws(() => validate(json, [2]), { status: 400 });
      assert.equal(size(), 2);
    });

    it('preserves charset aliases, optional bodies and 415s on a warm cache', () => {
      const { validate, size } = fixture({
        [json + '; charset=utf-8']: object,
      });
      validate(json, {});
      validate(json + '; charset=UTF-8', {});
      assert.equal(size(), 1);
      validate();
      assert.throws(() => validate('image/png', {}), { status: 415 });
      assert.equal(size(), 2);
    });

    it('reuses one handler when no request body is declared', () => {
      const { validate, size } = fixture();
      validate();
      validate(json);
      validate('text/plain');
      assert.equal(size(), 1);
    });

    it('selects exact, equivalent, subtype and global wildcards in order', () => {
      const { validate, size } = fixture({
        '*/*': object,
        'application/*': array,
        [json]: object,
      });
      validate('text/plain', {});
      validate('application/xml', [1]);
      validate(json, {});
      validate(json + '; profile=other', {});
      assert.throws(() => validate('application/xml', {}), { status: 400 });
      assert.equal(size(), 3);
    });

    it('uses an explicit UTF-8 schema before the generic JSON fallback', () => {
      const utf8 = json + '; charset=utf-8';
      for (const first of [true, false]) {
        const { validate, size } = fixture(
          first
            ? { [utf8]: array, [json]: object }
            : { [json]: object, [utf8]: array },
        );
        validate(json, {});
        for (const header of [
          utf8,
          json + ';charset=UTF-8',
          'Application/JSON; Charset=utf-8',
        ]) {
          validate(header, [1]);
          assert.throws(() => validate(header, {}), { status: 400 });
        }
        validate(json + '; charset=iso-8859-1', {});
        validate(json + '; charset=utf-8; profile=other', {});
        assert.equal(size(), 2);
      }
    });

    it('respects declaration order when two equivalent media types match', () => {
      const utf8 = versioned + '; charset=utf-8';
      for (const first of [true, false]) {
        const { validate } = fixture(
          first
            ? { [utf8]: array, [json]: object }
            : { [json]: object, [utf8]: array },
        );
        validate(versioned, first ? [1] : {});
        assert.throws(() => validate(versioned, first ? {} : [1]), {
          status: 400,
        });
        validate(utf8, [1]);
        validate(json, {});
      }
    });

    it('keeps the first normalized match and checks wildcard boundaries', () => {
      const { validate } = fixture({
        '*/*': object,
        'application/*': array,
        'APPLICATION/JSON': object,
        [json]: array,
      });
      validate(json, {});
      validate(json + '; profile=p', {});
      validate('application/xml; profile=p', [1]);
      validate('applicationx/xml', {});
      validate('application/', {});
      assert.throws(() => validate('application/xml; profile=p', {}), {
        status: 400,
      });
    });

    it('parses nested multipart fields only on multipart requests sharing a wildcard', () => {
      const { validate, size } = fixture({
        '*/*': {
          schema: { type: 'object', properties: { data: object.schema } },
        },
      });
      const multipart = 'multipart/form-data; boundary=';
      validate(json, { data: {} });
      for (const boundary of ['one', 'two']) {
        assert.deepEqual(validate(multipart + boundary, { data: '{}' }), {
          data: {},
        });
        assert.throws(() => validate(json, { data: '{}' }), { status: 400 });
      }
      assert.equal(size(), 1);
    });

    it('keeps validation errors local to each payload and operation', () => {
      const { doc, request, operation } = fixture();
      const validator = new RequestValidator(doc, options);
      const other = {
        ...operation,
        parameters: [{
          in: 'query' as const,
          name: 'limit',
          required: true,
          schema: { type: 'integer' as const },
        }],
      };
      for (const type of [undefined, json, 'text/plain']) {
        const req = request(type);
        req.openapi.schema = other;
        assert.throws(() => validator.validate(req, null, () => {}), {
          status: 400,
          errors: [{
            path: '/query/limit',
            message: "must have required property 'limit'",
            errorCode: 'required.openapi.validation',
          }],
        });
        validator.validate(request(type), null, () => {});
      }
      assert.equal(validator['middlewareCache'].size, 2);
    });

    it('checks each query against the matched operation after warmup', () => {
      const { doc, request, operation } = fixture();
      doc.components = {
        securitySchemes: { key: { type: 'apiKey', in: 'query', name: 'token' } },
      };
      operation.security = [{ key: [] }];
      operation.parameters = [
        { in: 'query', name: 'q', schema: { type: 'string' }, allowEmptyValue: true },
      ];
      const validator = new RequestValidator(doc, options);
      const check = (query: Record<string, string>, schema = operation) => {
        const req = request();
        req.openapi.schema = schema;
        req.query = query;
        req.originalUrl += '?' + new URLSearchParams(query);
        validator.validate(req, null, () => {});
      };
      check({ token: 'abc', q: '' });
      assert.throws(() => check({ other: '1' }), {
        status: 400, message: "Unknown query parameter 'other'",
      });
      assert.throws(() => check({ token: '' }), {
        status: 400, message: "Empty value found for query parameter 'token'",
      });
      assert.throws(() => check({ token: 'abc' }, { responses: {} }), {
        status: 400, message: "Unknown query parameter 'token'",
      });
      check({ other: '1' }, {
        responses: {},
        parameters: [{
          in: 'query',
          name: 'filters',
          schema: { type: 'object', additionalProperties: true },
        }],
      });
      check({ token: 'def', q: 'value' });
    });

    it('rechecks open query objects after the validator is warm', () => {
      const { doc, request, operation } = fixture();
      const schema = { type: 'object' as const, additionalProperties: true };
      operation.parameters = [
        { in: 'query', name: 'filter', style: 'deepObject', explode: true, schema },
      ];
      const validator = new RequestValidator(doc, options);
      const check = () => {
        const req = request();
        req.query = { extra: '1' };
        req.originalUrl += '?extra=1';
        let called = false;
        validator.validate(req, null, () => {
          called = true;
        });
        assert.ok(called);
      };

      check();
      schema.additionalProperties = false;
      assert.throws(check, {
        status: 400,
        message: "Unknown query parameter 'extra'",
      });
      schema.additionalProperties = true;
      check();
    });

    it('uses the matched request declaration after a method change', () => {
      const { doc, request, operation } = fixture({ 'application/vnd.item+json': object });
      const patch = { ...operation, requestBody: { content: { [json]: array } } };
      const validator = new RequestValidator(doc, options);
      const postReq = request('application/vnd.item+json', {});
      postReq.method = 'PATCH';
      validator.validate(postReq, null, () => {});
      const patchReq = request(json, [1]);
      patchReq.method = 'PATCH';
      patchReq.openapi.schema = patch;
      validator.validate(patchReq, null, () => {});
      patchReq.body = {};
      assert.throws(() => validator.validate(patchReq, null, () => {}), { status: 400 });
    });

    it('keeps matched responses separate after a downstream method override', () => {
      const { doc, request, operation } = fixture();
      const patch = { responses: { 200: operation.responses[201] } };
      doc.paths['/items']['patch'] = patch;
      const validator = new ResponseValidator(doc, options);
      const postReq = request('application/x-www-form-urlencoded');
      postReq.method = 'PATCH';
      const patchReq = request(json);
      patchReq.method = 'PATCH';
      validator._getOrBuildValidator(postReq, operation.responses);
      const validators = validator._getOrBuildValidator(patchReq, patch.responses);
      const check = (body: object) =>
        validator._validate({
          validators, body, statusCode: 200, path: '/items', accepts: [json],
        });
      check([1]);
      assert.throws(() => check({}), { status: 500 });
    });

    it('preserves media order and fallback across warm response statuses', () => {
      const { doc, request, operation } = fixture();
      const list = 'application/vnd.list+json';
      operation.responses['2XX'] = {
        description: 'list first',
        content: { [list]: array, [json]: object },
      };
      operation.responses.default = { description: 'empty' };
      const validator = new ResponseValidator(doc, options);
      const validators = validator._getOrBuildValidator(request(), operation.responses);
      const check = (statusCode: number, accepts: string[], body: object) =>
        validator._validate({ validators, statusCode, accepts, body, path: '/items' });

      check(200, [list], [1]);
      check(200, ['application/*'], {});
      check(202, ['application/*'], [1]);
      check(202, [json + '; charset=utf-8'], {});
      check(202, ['text/plain'], [1]);
      check(200, [], {});
      check(400, [], undefined);
      assert.throws(() => check(400, [], {}), { status: 500 });
      assert.throws(() => check(202, ['*/*'], {}), { status: 500 });
      assert.throws(() => check(200, [list, json], {}), { status: 500 });
    });

    it('shares response validators while selecting status and media type per response', () => {
      const { doc, request, operation } = fixture();
      const validator = new ResponseValidator(doc, options);
      const get = (type?: string) =>
        validator._getOrBuildValidator(request(type), operation.responses);
      const validators = get();
      for (let i = 0; i < 250; i++)
        assert.equal(get(`${json}; profile=p${i}`), validators);
      const check = (statusCode: number, accept: string, body: object) =>
        validator._validate({
          validators,
          body,
          statusCode,
          path: '/items',
          accepts: [accept],
        });
      check(200, json, {});
      check(200, 'application/vnd.list+json', [1]);
      check(201, json, [1]);
      assert.throws(() => check(201, json, {}), { status: 500 });
      assert.throws(() => check(200, 'application/vnd.list+json', {}), {
        status: 500,
      });
    });
  });
}
