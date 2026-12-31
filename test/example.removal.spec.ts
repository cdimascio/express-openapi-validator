import { expect } from 'chai';
import * as express from 'express';
import * as request from 'supertest';
import { middleware } from '../src';
import * as cloneDeep from 'lodash.clonedeep';
import * as path from 'path';
import { AjvOptions } from '../src/framework/ajv/options';
import { OpenApiSpecLoader } from '../src/framework/openapi.spec.loader';
import { NormalizedOpenApiValidatorOpts, OpenAPIV3 } from '../src/framework/types';
import { SchemaPreprocessor } from '../src/middlewares/parsers/schema.preprocessor';

describe('SchemaPreprocessor example removal', () => {
  let originalApiDoc: any;
  let ajvOptions: AjvOptions;


  before(async () => {
    const apiSpecPath = path.join('test', 'resources', 'openapi.yaml');
    const options: NormalizedOpenApiValidatorOpts = {
      apiSpec: apiSpecPath,
      validateApiSpec: true,
      validateResponses: false,
      validateRequests: {},
      validateSecurity: false,
      fileUploader: true,
      $refParser: {
        mode: 'bundle',
      },
      operationHandlers: false,
      formats: {},
      validateFormats: true,
      // unknownFormats?: never;
      serDes: [],
    };
    // const oav = new OpenApiValidator(options);
    const spec = await new OpenApiSpecLoader({
      apiDoc: cloneDeep(options.apiSpec),
      validateApiSpec: options.validateApiSpec,
      $refParser: options.$refParser,
    }).load();

    ajvOptions = new AjvOptions(options);
    originalApiDoc = spec.apiDoc
  });

  it('should remove example properties from the GET /pets API request document', () => {
    // Create preprocessor instance
    const preprocessor = new SchemaPreprocessor(
      originalApiDoc,
      ajvOptions.preprocessor,
      ajvOptions.response,
    );

    // Run the preProcess method
    const result = preprocessor.preProcess();

    // Check that examples were removed from parameters
    const paths = result.apiDoc.paths;
    const petsParams = paths?.['/pets']?.get
      ?.parameters as OpenAPIV3.ParameterObject[];
    const limitParam = petsParams.find(
      (p) => (p as OpenAPIV3.ParameterObject).name === 'limit',
    )!;
    expect(limitParam.schema).to.not.have.property('example');
    expect(limitParam).to.not.have.property('example');

    const json = petsParams.find((p) => p.name === 'testJson');
    expect(json.content['application/json']).not.to.have.property('example');

    // Check that examples were removed from response content
    const petsResponse = paths?.['/pets']?.get?.responses?.[
      '200'
    ]! as OpenAPIV3.ResponseObject;
    expect(petsResponse.content!['application/json']).to.not.have.property(
      'example',
    );
    expect(
      petsResponse.content!['application/json'].schema,
    ).to.not.have.property('example');
  });


  it('should remove example properties from the GET /pets API response document', () => {
    // Create preprocessor instance
    const preprocessor = new SchemaPreprocessor(
      originalApiDoc,
      ajvOptions.preprocessor,
      ajvOptions.response,
    );

    // Run the preProcess method
    const result = preprocessor.preProcess();

    const petsGet = result.apiDoc.paths!['/pets'].get!;
    const petsGetRes = petsGet?.responses!
    const entries = Object.entries(petsGetRes);
    entries.forEach(([key, value]) => {
      const contentMediaTypes = (value! as OpenAPIV3.ResponseObject).content!;
      const content = contentMediaTypes['application/json'];
      expect(content).to.not.have.property('example');
      expect(content.schema).to.not.have.property('example');
    });
  });

  it('should remove example properties components:', () => {
    const preprocessor = new SchemaPreprocessor(
      originalApiDoc,
      ajvOptions.preprocessor,
      ajvOptions.response,
    );

    const result = preprocessor.preProcess();

    const components = result.apiDoc.components
    expect(components).to.not.have.property('examples');
  });
});

for (const openapi of ['3.0.3', '3.1.0']) {
  describe(`Example annotations in OpenAPI ${openapi}`, () => {
    const examples = {
      first: { value: { id: 'same' } },
      second: { value: { id: 'same' } },
    };

    it('cleans parameter and header annotations in both documents without deleting data', () => {
      const data = { example: 'a', examples: 'b' };
      const schema = () => ({
        type: 'object',
        default: data,
        'x-data': data,
        properties: {
          example: { type: 'string', example: 'a' },
          examples: { type: 'string' },
        },
      });
      const content = () => ({
        'application/json': { schema: schema(), examples },
      });
      const ref = { $ref: '#/components/headers/Result' };
      const doc = {
        openapi,
        info: { title: 'Examples', version: '1' },
        components: {
          parameters: {
            Filter: { name: 'filter', in: 'query', content: content() },
          },
          headers: { Result: { schema: schema(), example: data } },
        },
        paths: {
          '/ping': {
            get: {
              parameters: [{ $ref: '#/components/parameters/Filter' }],
              responses: {
                200: {
                  description: 'OK',
                  headers: { example: ref, examples: { content: content() } },
                },
              },
            },
          },
        },
      };
      const { apiDoc, apiDocRes } = new SchemaPreprocessor(
        doc as OpenAPIV3.DocumentV3,
        { serDesMap: {} },
        {},
      ).preProcess();
      for (const result of [apiDoc, apiDocRes] as unknown as (typeof doc)[]) {
        const headers = result.paths['/ping'].get.responses[200].headers;
        expect(headers.example).to.deep.equal({
          $ref: '#/components/headers/Result',
        });
        const { parameters, headers: reusable } = result.components;
        expect(reusable.Result).not.to.have.property('example');
        for (const value of [parameters.Filter, headers.examples]) {
          const media = value.content['application/json'];
          expect(media).not.to.have.property('examples');
          expect(media.schema.properties.example).not.to.have.property(
            'example',
          );
        }
        const resultSchema = reusable.Result.schema;
        expect(resultSchema.properties).to.deep.equal({
          example: { type: 'string' },
          examples: { type: 'string' },
        });
        expect(resultSchema.default).to.deep.equal({
          example: 'a',
          examples: 'b',
        });
        expect(resultSchema['x-data']).to.deep.equal({
          example: 'a',
          examples: 'b',
        });
      }
    });

    it('cleans multipart headers with response validation disabled', () => {
      const header = {
        schema: { type: 'string', example: 'text' },
        example: 'text',
      };
      const media = {
        schema: { type: 'object', properties: { file: { type: 'string' } } },
        encoding: { file: { headers: { 'X-File': header } } },
      };
      const post = {
        requestBody: { content: { 'multipart/form-data': media } },
        responses: { 204: { description: 'OK' } },
      };
      new SchemaPreprocessor(
        {
          openapi,
          info: { title: 'Upload', version: '1' },
          paths: { '/': { post } },
        } as OpenAPIV3.DocumentV3,
        { serDesMap: {} },
        undefined,
      ).preProcess();
      expect(header).to.deep.equal({ schema: { type: 'string' } });
    });

    it('validates responses when examples reuse an id (#931)', async () => {
      const content = {
        'application/json': {
          schema: {
            type: 'object',
            required: ['id'],
            properties: { id: { type: 'string' } },
          },
          examples,
        },
      };
      const apiSpec = {
        openapi,
        info: { title: 'Ping', version: '1' },
        components: { examples },
        paths: {
          '/ping': {
            post: {
              requestBody: { required: true, content },
              responses: { 200: { description: 'OK', content } },
            },
          },
        },
      };
      const app = express();
      app.use(
        express.json(),
        middleware({
          apiSpec: apiSpec as OpenAPIV3.DocumentV3,
          validateResponses: true,
        }),
      );
      app.post('/ping', (req, res) => {
        res.json(req.body.id === 'bad' ? {} : req.body);
      });
      app.use(((err, req, res, next) => {
        res.status(err.status || 500).send(err.message);
      }) as express.ErrorRequestHandler);
      const client = request(app);
      await client.post('/ping').send({ id: 'ok' }).expect(200, { id: 'ok' });
      await client.post('/ping').send({}).expect(400, /id/);
      await client
        .post('/ping')
        .send({ id: 'bad' })
        .expect(500, /required property 'id'/);
    });
  });
}
