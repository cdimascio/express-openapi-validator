import * as path from 'path';
import { expect } from 'chai';
import * as request from 'supertest';
import { createApp } from './common/app';
import { AppWithServer } from './common/app.common';
import { allOfDefault, resolveLocalRef } from '../src/middlewares/parsers/util';
import { ParametersSchemaParser } from '../src/middlewares/parsers/schema.parse';
import { createRequestAjv } from '../src/framework/ajv';
import { OpenAPIV3 } from '../src/framework/types';

describe('#1065 - parameter defaults inside allOf', () => {
  let app: AppWithServer;

  before(async () => {
    const apiSpec = path.join('test', 'resources', '1065.yaml');
    app = await createApp(
      { apiSpec },
      3005,
      (app) => {
        const echo = (req, res) =>
          res.json({
            query: req.query,
            header: req.headers['x-status'] ?? null,
            body: req.body ?? null,
          });
        app.get(`${app.basePath}/pets`, echo);
        app.get(`${app.basePath}/invalid-default`, echo);
        app.get(`${app.basePath}/param-ref`, echo);
        app.get(`${app.basePath}/cookies`, (req, res) => {
          res.json({ cookies: req.cookies });
        });
        app.get(`${app.basePath}/deep`, echo);
        app.post(`${app.basePath}/bodies`, echo);
        app.use((err, req, res, next) => {
          res.status(err.status ?? 500).json({
            message: err.message,
            errors: err.errors,
          });
        });
      },
      false,
    );
  });

  after(() => app.server.close());

  const getPets = (query: Record<string, string> = {}) =>
    request(app).get(`${app.basePath}/pets`).query(query).expect(200);

  it('should apply a default from an allOf member next to a $ref', async () =>
    getPets().then((r) => expect(r.body.query.status).to.equal('available')));

  it('should apply a default from an inline allOf member', async () =>
    getPets().then((r) =>
      expect(r.body.query.inline).to.equal('inline-default'),
    ));

  it('should apply a default from a referenced allOf member', async () =>
    getPets().then((r) => expect(r.body.query.fromRef).to.equal('pending')));

  it('should apply a default found through nested references', async () =>
    getPets().then((r) => expect(r.body.query.nested).to.equal('pending')));

  it('should apply a default that several members agree on', async () =>
    getPets().then((r) => {
      expect(r.body.query.sameTwice).to.equal('pending');
      expect(r.body.query.sameArray).to.deep.equal(['a', 'b']);
    }));

  it('should apply no default when allOf members disagree', async () =>
    getPets().then((r) => {
      expect(r.body.query).to.not.have.property('conflict');
      expect(r.body.query).to.not.have.property('nestedConflict');
    }));

  it('should keep an explicit default on the parameter schema', async () =>
    getPets().then((r) => {
      expect(r.body.query.explicitOverConflict).to.equal('sold');
      expect(r.body.query.explicitOverAgreement).to.equal('sold');
    }));

  it('should stop at an explicit default on a referenced schema', async () =>
    getPets().then((r) =>
      expect(r.body.query.nestedExplicit).to.equal('sold'),
    ));

  it('should apply a default when the parameter schema is a $ref to an allOf', async () =>
    getPets().then((r) =>
      expect(r.body.query.viaRefParam).to.equal('available'),
    ));

  it('should follow a $ref into another part of the document', async () =>
    getPets().then((r) =>
      expect(r.body.query.viaParameterPointer).to.equal('pending'),
    ));

  it('should reject a missing required cookie whose default is in allOf', async () =>
    request(app)
      .get(`${app.basePath}/cookies`)
      .expect(400)
      .then((r) => expect(r.body.message).to.include('session')));

  it('should not report an inferred cookie default as validated', async () =>
    request(app)
      .get(`${app.basePath}/cookies`)
      .set('Cookie', 'session=xyz')
      .expect(200)
      .then((r) => expect(r.body.cookies).to.deep.equal({ session: 'xyz' })));

  it('should not add a default to a shared schema used elsewhere', async () =>
    getPets().then((r) => expect(r.body.query).to.not.have.property('plain')));

  it('should not infer a default from oneOf, anyOf or not', async () =>
    getPets().then((r) => {
      expect(r.body.query).to.not.have.property('oneOfDefault');
      expect(r.body.query).to.not.have.property('anyOfDefault');
      expect(r.body.query).to.not.have.property('notDefault');
    }));

  it('should apply falsy defaults', async () =>
    getPets().then((r) => {
      expect(r.body.query.falseDefault).to.equal(false);
      expect(r.body.query.zeroDefault).to.equal(0);
      expect(r.body.query.emptyDefault).to.equal('');
      expect(r.body.query.rootFalse).to.equal(false);
    }));

  it('should infer through a $ref parameter whose schema leaves components.schemas', async () => {
    await request(app)
      .get(`${app.basePath}/param-ref`)
      .expect(200)
      .then((r) => expect(r.body.query.status).to.equal('pending'));
    await request(app)
      .get(`${app.basePath}/param-ref`)
      .query({ status: 'available' })
      .expect(200)
      .then((r) => expect(r.body.query.status).to.equal('available'));
  });

  it('should apply defaults of other types', async () =>
    getPets().then((r) => {
      expect(r.body.query.flag).to.equal(true);
      expect(r.body.query.count).to.equal(5);
    }));

  it('should apply a default to a parameter with explode false', async () =>
    getPets().then((r) =>
      expect(r.body.query.unexploded).to.equal('available'),
    ));

  it('should apply a default to a header parameter', async () =>
    getPets().then((r) => expect(r.body.header).to.equal('available')));

  it('should keep explicitly supplied values', async () =>
    getPets({
      status: 'pending',
      fromRef: 'sold',
      unexploded: 'sold',
    }).then((r) => {
      expect(r.body.query.status).to.equal('pending');
      expect(r.body.query.fromRef).to.equal('sold');
      expect(r.body.query.unexploded).to.equal('sold');
    }));

  it('should keep explicitly supplied falsy values', async () =>
    getPets({ flag: 'false', count: '0' }).then((r) => {
      expect(r.body.query.flag).to.equal(false);
      expect(r.body.query.count).to.equal(0);
    }));

  it('should validate an inferred default like any other value', async () =>
    request(app)
      .get(`${app.basePath}/invalid-default`)
      .expect(400)
      .then((r) => {
        expect(r.body.errors[0].path).to.equal('/query/status');
        expect(r.body.errors[0].errorCode).to.equal('enum.openapi.validation');
      }));

  it('should leave deepObject parameters as they were', async () =>
    request(app)
      .get(`${app.basePath}/deep`)
      .expect(200)
      .then((r) => expect(r.body.query).to.not.have.property('deep')));

  it('should not infer defaults for request bodies', async () =>
    request(app)
      .post(`${app.basePath}/bodies`)
      .send({})
      .expect(200)
      .then((r) => expect(r.body.body).to.deep.equal({})));
});

describe('#1065 - allOfDefault', () => {
  const deepFreeze = <T>(o: T): T => {
    if (o && typeof o === 'object') {
      Object.values(o).forEach(deepFreeze);
      Object.freeze(o);
    }
    return o;
  };
  const resolver = (schemas: Record<string, object>) => (ref: string) =>
    schemas[ref];

  it('should return undefined when there is no allOf default', () => {
    expect(allOfDefault({ type: 'string' }, resolver({}))).to.be.undefined;
    expect(allOfDefault({ allOf: [{ type: 'string' }] }, resolver({}))).to.be
      .undefined;
  });

  it('should return undefined for a $ref it cannot resolve', () => {
    expect(allOfDefault({ allOf: [{ $ref: '#/missing' }] }, resolver({}))).to.be
      .undefined;
    // The missing schema could hold a different default.
    expect(
      allOfDefault(
        { allOf: [{ $ref: '#/missing' }, { default: 'x' }] },
        resolver({}),
      ),
    ).to.be.undefined;
  });

  it('should return a default that is null', () => {
    expect(allOfDefault({ allOf: [{ default: null }] }, resolver({}))).to.be
      .null;
  });

  it('should treat structurally identical defaults as one value', () => {
    const schema = {
      allOf: [{ default: { a: [1, 2] } }, { default: { a: [1, 2] } }],
    };
    expect(allOfDefault(schema, resolver({}))).to.deep.equal({ a: [1, 2] });
  });

  it('should return undefined for defaults that differ', () => {
    const schema = {
      allOf: [{ default: { a: [1, 2] } }, { default: { a: [2, 1] } }],
    };
    expect(allOfDefault(schema, resolver({}))).to.be.undefined;
  });

  it('should stop on a reference cycle', () => {
    const schemas: Record<string, object> = {};
    schemas['#/A'] = { allOf: [{ $ref: '#/A' }, { default: 'x' }] };
    schemas['#/B'] = { allOf: [{ $ref: '#/C' }] };
    schemas['#/C'] = { allOf: [{ $ref: '#/B' }] };
    expect(allOfDefault({ $ref: '#/A' }, resolver(schemas))).to.equal('x');
    expect(allOfDefault({ $ref: '#/B' }, resolver(schemas))).to.be.undefined;
  });

  it('should stop on a reference cycle when each lookup returns a new object', () => {
    const schemas: Record<string, object> = {
      '#/A': { allOf: [{ $ref: '#/A' }, { default: 'x' }] },
    };
    const copying = (ref: string) =>
      schemas[ref] && JSON.parse(JSON.stringify(schemas[ref]));
    expect(allOfDefault({ $ref: '#/A' }, copying)).to.equal('x');
  });

  it('should read a repeated $ref and its sibling allOf', () => {
    const schemas = { '#/S': { type: 'string' } };
    expect(
      allOfDefault(
        {
          allOf: [
            { $ref: '#/S', allOf: [{ default: 'available' }] },
            { $ref: '#/S', allOf: [{ default: 'pending' }] },
          ],
        },
        resolver(schemas),
      ),
    ).to.be.undefined;
    expect(
      allOfDefault(
        {
          allOf: [
            { $ref: '#/S' },
            { $ref: '#/S', allOf: [{ default: 'available' }] },
          ],
        },
        resolver(schemas),
      ),
    ).to.equal('available');
  });

  it('should treat a reference to an inherited key as unresolved', () => {
    const doc = { components: { schemas: {} } };
    expect(
      allOfDefault(
        {
          allOf: [
            { $ref: '#/components/schemas/toString' },
            { default: 'fallback' },
          ],
        },
        (ref) => resolveLocalRef(doc, ref),
      ),
    ).to.be.undefined;
  });

  it('should not modify the schemas it reads when they agree', () => {
    const schemas = deepFreeze({ '#/S': { default: 'pending' } });
    expect(
      allOfDefault(deepFreeze({ allOf: [{ $ref: '#/S' }] }), resolver(schemas)),
    ).to.equal('pending');
  });

  it('should not modify the schemas it reads', () => {
    const shared = deepFreeze({
      allOf: [{ $ref: '#/S' }, { default: 'available' }],
    });
    const schemas = deepFreeze({
      '#/S': { type: 'string', default: 'pending' },
    });
    expect(allOfDefault(shared, resolver(schemas))).to.be.undefined;
    expect(allOfDefault({ allOf: [shared] }, resolver(schemas))).to.be
      .undefined;
  });
});

describe('#1065 - ParametersSchemaParser', () => {
  it('should put an inferred default on a copy of a shared schema', () => {
    const apiDoc = {
      openapi: '3.0.4',
      info: { title: 't', version: '1' },
      paths: {},
      components: {
        schemas: {
          Status: { type: 'string', enum: ['available', 'pending'] },
          StatusAllOf: {
            allOf: [
              { $ref: '#/components/schemas/Status' },
              { default: 'available' },
            ],
          },
        },
      },
    } as unknown as OpenAPIV3.DocumentV3;
    const ajv = createRequestAjv(apiDoc, { formats: {} });
    const parsed = new ParametersSchemaParser(ajv as never, apiDoc).parse(
      '/pets',
      [
        {
          name: 'status',
          in: 'query',
          schema: { $ref: '#/components/schemas/StatusAllOf' },
        },
      ],
    );

    expect(
      (parsed.query as { properties: Record<string, { default: unknown }> })
        .properties.status.default,
    ).to.equal('available');
    const shared = ajv.getSchema('#/components/schemas/StatusAllOf')
      .schema as Record<string, unknown>;
    expect(shared).to.not.have.property('default');
    expect(apiDoc.components.schemas.StatusAllOf).to.not.have.property(
      'default',
    );
  });
});

describe('#1065 - resolveLocalRef', () => {
  const doc = {
    paths: { '/pets': { x: 1 } },
    'a~b': 2,
    'a b': 3,
  };

  it('should decode escaped JSON pointer tokens', () => {
    expect(resolveLocalRef(doc, '#/paths/~1pets/x')).to.equal(1);
    expect(resolveLocalRef(doc, '#/a~0b')).to.equal(2);
    expect(resolveLocalRef(doc, '#/a%20b')).to.equal(3);
  });

  it('should return undefined for inherited keys and malformed escapes', () => {
    expect(resolveLocalRef(doc, '#/toString')).to.be.undefined;
    expect(resolveLocalRef(doc, '#/paths/constructor')).to.be.undefined;
    expect(resolveLocalRef(doc, '#/bad%ZZ')).to.be.undefined;
  });

  it('should return undefined for a missing or non-local reference', () => {
    expect(resolveLocalRef(doc, '#/paths/missing/x')).to.be.undefined;
    expect(resolveLocalRef(doc, 'other.yaml#/a')).to.be.undefined;
    expect(resolveLocalRef(doc, 'a/paths/~1pets/x')).to.be.undefined;
  });
});

describe('#1065 - OpenAPI 3.1 $ref with a sibling default', () => {
  it('should not infer over a default written next to $ref', () => {
    const apiDoc = {
      openapi: '3.1.0',
      info: { title: 't', version: '1' },
      paths: {},
      components: {
        schemas: {
          Status: { type: 'string', enum: ['available', 'sold'] },
          StatusAllOf: {
            allOf: [
              { $ref: '#/components/schemas/Status' },
              { default: 'available' },
            ],
          },
        },
      },
    } as unknown as OpenAPIV3.DocumentV3_1;
    const ajv = createRequestAjv(apiDoc, { formats: {} });
    const parsed = new ParametersSchemaParser(ajv as never, apiDoc).parse(
      '/pets',
      [
        {
          name: 'status',
          in: 'query',
          schema: {
            $ref: '#/components/schemas/StatusAllOf',
            default: 'sold',
          },
        } as OpenAPIV3.ParameterObject,
      ],
    );
    // Upstream drops a default next to `$ref`. The inferred `allOf`
    // default must not take its place.
    expect(
      (parsed.query as { properties: Record<string, { default?: unknown }> })
        .properties.status.default,
    ).to.be.undefined;
  });
});

describe('#1065 - parameter locations and OpenAPI 3.1 root $ref', () => {
  type Parsed = Record<
    string,
    { properties?: Record<string, { default?: unknown }> }
  >;
  const components = {
    schemas: {
      Status: { type: 'string', enum: ['available', 'pending', 'sold'] },
      StatusAllOf: {
        allOf: [
          { $ref: '#/components/schemas/Status' },
          { default: 'available' },
        ],
      },
      Plain: { type: 'string' },
      Sold: { default: 'sold' },
    },
    parameters: {
      StatusParam: {
        name: 'status',
        in: 'query',
        schema: { type: 'string', enum: ['available'], default: 'bogus' },
      },
    },
  };
  const docFor = (openapi: string) =>
    ({
      openapi,
      info: { title: 't', version: '1' },
      paths: {},
      components,
    }) as unknown as OpenAPIV3.DocumentV3_1;
  const parse = (
    parameter: object,
    { openapi = '3.1.0', ajv }: { openapi?: string; ajv?: unknown } = {},
  ) => {
    const doc = docFor(openapi);
    return new ParametersSchemaParser(
      (ajv ?? createRequestAjv(doc, { formats: {} })) as never,
      doc,
    ).parse('/pets', [
      parameter as OpenAPIV3.ParameterObject,
    ]) as unknown as Parsed;
  };
  const statusOf = (parsed: Parsed) => parsed.query.properties.status.default;
  const conflicting = {
    name: 'status',
    in: 'query',
    schema: {
      $ref: '#/components/schemas/StatusAllOf',
      allOf: [{ default: 'sold' }],
    },
  };

  it('should not infer when a root $ref and its sibling allOf conflict', () => {
    expect(statusOf(parse(conflicting))).to.be.undefined;
  });

  it('should not infer on a conflict with a resolver that returns the target', () => {
    const mockAjv = {
      getSchema: (ref: string) =>
        ref === '#/components/schemas/StatusAllOf'
          ? { schema: components.schemas.StatusAllOf }
          : undefined,
    };
    expect(statusOf(parse(conflicting, { ajv: mockAjv }))).to.be.undefined;
  });

  it('should infer when a root $ref and its sibling allOf agree', () => {
    const agreeing = {
      ...conflicting,
      schema: { ...conflicting.schema, allOf: [{ default: 'available' }] },
    };
    expect(statusOf(parse(agreeing))).to.equal('available');
  });

  it('should not infer from a sibling allOf that validation drops', () => {
    // `normalizeParameter` validates only the `$ref` target, so a default
    // found only next to the `$ref` would skip validation.
    const sibling = {
      ...conflicting,
      schema: {
        $ref: '#/components/schemas/Plain',
        allOf: [{ enum: ['available'] }, { default: 'bogus' }],
      },
    };
    expect(statusOf(parse(sibling))).to.be.undefined;
  });

  it('should infer when a root $ref and its sibling agree on an array', () => {
    const doc = {
      ...docFor('3.1.0'),
      components: {
        schemas: {
          Tags: {
            allOf: [{ type: 'array' }, { default: ['a', 'b'] }],
          },
        },
      },
    } as unknown as OpenAPIV3.DocumentV3_1;
    const parsed = new ParametersSchemaParser(
      createRequestAjv(doc, { formats: {} }) as never,
      doc,
    ).parse('/pets', [
      {
        name: 'tags',
        in: 'query',
        schema: {
          $ref: '#/components/schemas/Tags',
          allOf: [{ default: ['a', 'b'] }],
        },
      } as OpenAPIV3.ParameterObject,
    ]) as unknown as Parsed;
    expect(parsed.query.properties.tags.default).to.deep.equal(['a', 'b']);
  });

  it('should not infer when a later or referenced sibling member conflicts', () => {
    const later = {
      ...conflicting,
      schema: {
        $ref: '#/components/schemas/StatusAllOf',
        allOf: [{ type: 'string' }, { $ref: '#/components/schemas/Sold' }],
      },
    };
    expect(statusOf(parse(later))).to.be.undefined;
  });

  it('should not infer when a sibling allOf has an unresolved $ref', () => {
    const unresolved = {
      ...conflicting,
      schema: {
        $ref: '#/components/schemas/StatusAllOf',
        allOf: [{ $ref: '#/components/schemas/Missing' }],
      },
    };
    expect(statusOf(parse(unresolved))).to.be.undefined;
  });

  it('should ignore siblings of a root $ref in OpenAPI 3.0', () => {
    expect(statusOf(parse(conflicting, { openapi: '3.0.3' }))).to.equal(
      'available',
    );
    const siblingDefault = {
      ...conflicting,
      schema: { $ref: '#/components/schemas/StatusAllOf', default: 'sold' },
    };
    expect(statusOf(parse(siblingDefault, { openapi: '3.0.3' }))).to.equal(
      'available',
    );
  });

  it('should infer through a root $ref with no default next to it', () => {
    const plain = {
      ...conflicting,
      schema: { $ref: '#/components/schemas/StatusAllOf' },
    };
    const typed = {
      ...conflicting,
      schema: {
        $ref: '#/components/schemas/StatusAllOf',
        allOf: [{ type: 'string' }],
      },
    };
    expect(statusOf(parse(plain))).to.equal('available');
    expect(statusOf(parse(typed))).to.equal('available');
  });

  it('should not infer for a root $ref outside components.schemas', () => {
    const outside = {
      name: 'status',
      in: 'query',
      schema: { $ref: '#/components/parameters/StatusParam/schema' },
    };
    expect(statusOf(parse(outside))).to.be.undefined;
  });

  it('should infer for a parameter described by content', () => {
    const parsed = parse({
      name: 'filter',
      in: 'query',
      content: {
        'application/json': {
          schema: { allOf: [{ type: 'string' }, { default: 'pending' }] },
        },
      },
    });
    expect(parsed.query.properties.filter.default).to.equal('pending');
  });

  it('should infer for query and header parameters only', () => {
    const schema = { allOf: [{ type: 'string' }, { default: 'pending' }] };
    const header = parse({ name: 'X-Status', in: 'header', schema });
    const required = parse({
      name: 'status',
      in: 'query',
      required: true,
      schema,
    });
    const cookie = parse({ name: 'status', in: 'cookie', schema });
    const pathParam = parse({
      name: 'status',
      in: 'path',
      required: true,
      schema,
    });
    expect(header.headers.properties['x-status'].default).to.equal('pending');
    expect(statusOf(required)).to.equal('pending');
    expect(cookie.cookies.properties.status.default).to.be.undefined;
    expect(pathParam.params.properties.status.default).to.be.undefined;
  });
});
