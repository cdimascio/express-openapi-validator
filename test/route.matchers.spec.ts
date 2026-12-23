import { strict as assert } from 'node:assert';
import { OpenApiContext } from '../src/framework/openapi.context';
import { OpenApiRequest } from '../src/framework/types';
import { applyOpenApiMetadata } from '../src/middlewares/openapi.metadata';

function createLookup(param = 'id') {
  const template = `/pets/{${param}}`;
  const paths = {
    '/pets/new': { get: { operationId: 'newPet' } },
    [template]: { get: { operationId: 'read' }, post: { operationId: 'edit' } },
  };
  const apiDoc = {
    openapi: '3.0.3' as const,
    info: { title: 'Pets', version: '1' },
    paths,
  };
  const routes = Object.entries(paths).flatMap(([path, operations]) =>
    Object.keys(operations).map((method) => ({
      basePath: '/v1',
      openApiRoute: '/v1' + path,
      expressRoute: '/v1' + path.replace(`{${param}}`, ':' + param),
      method: method.toUpperCase(),
      pathParams: path === template ? [param] : [],
    })),
  );
  const context = new OpenApiContext(
    { apiDoc, routes, basePaths: ['/v1'], serial: 1 },
    null,
  );
  const middleware = applyOpenApiMetadata(context, {
    ...apiDoc,
    paths: { ...paths, [template]: { post: { operationId: 'editResponse' } } },
  });

  return (path: string, method = 'GET', sensitive = false, strict = false) => {
    const settings = {
      'case sensitive routing': sensitive,
      'strict routing': strict,
    };
    const reads: string[] = [];
    const req = {
      path,
      method,
      baseUrl: '',
      originalUrl: path + '?q=test',
      app: {
        enabled(key: string) {
          reads.push(key);
          return settings[key];
        },
      },
    } as unknown as OpenApiRequest;
    middleware(req, null, () => {});
    assert.deepEqual(reads.sort(), Object.keys(settings).sort());
    return req.openapi;
  };
}

describe('route matcher reuse', () => {
  it('keeps decoded parameters and operation schemas local to each request', () => {
    const lookup = createLookup();
    const first = lookup('/v1/pets/a%20b');
    const second = lookup('/v1/pets/2', 'POST');
    assert.deepEqual(first.pathParams, { id: 'a b' });
    assert.deepEqual(second.pathParams, { id: '2' });
    assert.equal(first.schema.operationId, 'read');
    assert.equal(second.schema.operationId, 'edit');
    assert.equal(second['_responseSchema'].operationId, 'editResponse');
    assert.throws(() => lookup('/v1/pets/%ZZ'), { status: 400 });
  });

  it('keeps static route precedence and Allow after warming a parameter route', () => {
    const lookup = createLookup();
    lookup('/v1/pets/1');
    assert.equal(lookup('/v1/pets/new').schema.operationId, 'newPet');
    assert.throws(() => lookup('/v1/pets/new', 'POST'), {
      status: 405,
      headers: { Allow: 'GET' },
    });
  });

  it('respects case settings across calls and preserves optional trailing slashes', () => {
    const lookup = createLookup();
    for (const strict of [false, true]) {
      const path = '/v1/PETS/1/';
      assert.equal(lookup(path, 'GET', false, strict).pathParams.id, '1');
      assert.throws(() => lookup(path, 'GET', true, strict), { status: 404 });
      assert.equal(lookup(path, 'GET', false, strict).pathParams.id, '1');
    }
  });

  it('isolates route tables across middleware instances', () => {
    const byId = createLookup();
    const byName = createLookup('name');
    assert.deepEqual(byId('/v1/pets/1').pathParams, { id: '1' });
    assert.deepEqual(byName('/v1/pets/sam').pathParams, { name: 'sam' });
  });
});
