import { expect } from 'chai';
import * as express from 'express';
import * as request from 'supertest';
import * as OpenApiValidator from '../src';
import { OpenAPIV3 } from '../src/framework/types';

function buildMultiDiscriminatorSpec(version: '3.0.3' | '3.1.0') {
  return {
    openapi: version,
    info: {
      title: 'Shared discriminator propertyName (#1088)',
      version: '1.0.0',
    },
    components: {
      schemas: {
        Dog: {
          type: 'object',
          additionalProperties: false,
          required: ['type', 'name', 'breed'],
          properties: {
            type: { type: 'string' },
            name: { type: 'string' },
            breed: { type: 'string' },
          },
        },
        Cat: {
          type: 'object',
          additionalProperties: false,
          required: ['type', 'name', 'indoor'],
          properties: {
            type: { type: 'string' },
            name: { type: 'string' },
            indoor: { type: 'boolean' },
          },
        },
        Car: {
          type: 'object',
          additionalProperties: false,
          required: ['type', 'wheels'],
          properties: {
            type: { type: 'string' },
            wheels: { type: 'integer' },
          },
        },
        Bike: {
          type: 'object',
          additionalProperties: false,
          required: ['type', 'gears'],
          properties: {
            type: { type: 'string' },
            gears: { type: 'integer' },
          },
        },
        House: {
          type: 'object',
          additionalProperties: false,
          required: ['type', 'floors'],
          properties: {
            type: { type: 'string' },
            floors: { type: 'integer' },
          },
        },
        Apartment: {
          type: 'object',
          additionalProperties: false,
          required: ['type', 'unit'],
          properties: {
            type: { type: 'string' },
            unit: { type: 'string' },
          },
        },
        Animal: {
          oneOf: [
            { $ref: '#/components/schemas/Dog' },
            { $ref: '#/components/schemas/Cat' },
          ],
          discriminator: {
            propertyName: 'type',
            mapping: {
              dog: '#/components/schemas/Dog',
              cat: '#/components/schemas/Cat',
            },
          },
        },
        Vehicle: {
          oneOf: [
            { $ref: '#/components/schemas/Car' },
            { $ref: '#/components/schemas/Bike' },
          ],
          discriminator: {
            propertyName: 'type',
            mapping: {
              car: '#/components/schemas/Car',
              bike: '#/components/schemas/Bike',
            },
          },
        },
        Building: {
          oneOf: [
            { $ref: '#/components/schemas/House' },
            { $ref: '#/components/schemas/Apartment' },
          ],
          discriminator: {
            propertyName: 'type',
            mapping: {
              house: '#/components/schemas/House',
              apartment: 'Apartment',
            },
          },
        },
      },
    },
    paths: {
      '/animals': {
        post: {
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Animal' },
              },
            },
          },
          responses: { 200: { description: 'OK' } },
        },
      },
      '/vehicles': {
        post: {
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Vehicle' },
              },
            },
          },
          responses: { 200: { description: 'OK' } },
        },
      },
      '/entities': {
        post: {
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  oneOf: [
                    { $ref: '#/components/schemas/Animal' },
                    { $ref: '#/components/schemas/Vehicle' },
                    { $ref: '#/components/schemas/Building' },
                  ],
                },
              },
            },
          },
          responses: { 200: { description: 'OK' } },
        },
      },
      '/entities-tagged': {
        post: {
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  oneOf: [
                    { $ref: '#/components/schemas/Animal' },
                    { $ref: '#/components/schemas/Vehicle' },
                    { $ref: '#/components/schemas/Building' },
                  ],
                  discriminator: {
                    propertyName: 'type',
                  },
                },
              },
            },
          },
          responses: { 200: { description: 'OK' } },
        },
      },
      '/bundle': {
        post: {
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['animal', 'vehicle', 'building'],
                  properties: {
                    animal: { $ref: '#/components/schemas/Animal' },
                    vehicle: { $ref: '#/components/schemas/Vehicle' },
                    building: { $ref: '#/components/schemas/Building' },
                  },
                },
              },
            },
          },
          responses: { 200: { description: 'OK' } },
        },
      },
    },
  };
}

function createTestApp(
  version: '3.0.3' | '3.1.0',
  validateRequests: boolean | { discriminator?: boolean; allErrors?: boolean },
) {
  const app = express();
  app.use(express.json());
  app.use(
    OpenApiValidator.middleware({
      apiSpec: buildMultiDiscriminatorSpec(
        version,
      ) as unknown as OpenAPIV3.DocumentV3,
      validateRequests,
    }),
  );
  for (const route of [
    '/animals',
    '/vehicles',
    '/entities',
    '/entities-tagged',
    '/bundle',
  ]) {
    app.post(route, (req, res) => {
      res.status(200).json(req.body);
    });
  }
  app.use(((err, _req, res, _next) => {
    res.status(err.status || 500).json({
      message: err.message,
      errors: err.errors,
    });
  }) as express.ErrorRequestHandler);
  return app;
}

for (const version of ['3.0.3', '3.1.0'] as const) {
  describe(`shared discriminator.propertyName across schemas (#1088) - OpenAPI ${version}`, () => {
    describe('default validateRequests: true', () => {
      const app = createTestApp(version, true);

      it('scopes discriminator options to each endpoint schema', async () => {
        await request(app)
          .post('/animals')
          .send({ type: 'dog', name: 'Buddy', breed: 'Golden Retriever' })
          .expect(200);

        const bad = await request(app)
          .post('/animals')
          .send({ type: 'car', wheels: 4 })
          .expect(400);
        expect(bad.body.message).to.include('allowed values: dog, cat');
      });

      for (const endpoint of ['/entities', '/entities-tagged']) {
        it(`dispatches composed multi-schema union accurately on ${endpoint}`, async () => {
          await request(app)
            .post(endpoint)
            .send({ type: 'dog', name: 'Buddy', breed: 'Golden Retriever' })
            .expect(200);

          await request(app)
            .post(endpoint)
            .send({ type: 'car', wheels: 4 })
            .expect(200);

          await request(app)
            .post(endpoint)
            .send({ type: 'apartment', unit: '4B' })
            .expect(200);

          const missingBreed = await request(app)
            .post(endpoint)
            .send({ type: 'dog', name: 'Buddy' })
            .expect(400);
          expect(missingBreed.body.errors).to.have.lengthOf(1);
          expect(missingBreed.body.errors[0].path).to.equal('/breed');

          const unknownType = await request(app)
            .post(endpoint)
            .send({ type: 'spaceship' })
            .expect(400);
          expect(unknownType.body.message).to.include(
            'dog, cat, car, bike, house, apartment',
          );
        });
      }
    });

    describe('validateRequests: { discriminator: true, allErrors: true }', () => {
      const app = createTestApp(version, {
        discriminator: true,
        allErrors: true,
      });

      it('supports discriminator.mapping without crashing and scopes nested properties to their owning schema', async () => {
        await request(app)
          .post('/bundle')
          .send({
            animal: { type: 'dog', name: 'Buddy', breed: 'Golden Retriever' },
            vehicle: { type: 'car', wheels: 4 },
            building: { type: 'apartment', unit: '12A' },
          })
          .expect(200);

        const crossContaminated = await request(app)
          .post('/bundle')
          .send({
            animal: { type: 'car', wheels: 4 },
            vehicle: { type: 'car', wheels: 4 },
            building: { type: 'house', floors: 2 },
          })
          .expect(400);
        expect(crossContaminated.body.errors).to.have.lengthOf(1);
        expect(crossContaminated.body.errors[0].path).to.equal('/body/animal');
        expect(crossContaminated.body.errors[0].errorCode).to.equal(
          'discriminator.openapi.validation',
        );

        const missingField = await request(app)
          .post('/bundle')
          .send({
            animal: { type: 'dog', name: 'Buddy' },
            vehicle: { type: 'bike', gears: 7 },
            building: { type: 'house', floors: 2 },
          })
          .expect(400);
        expect(missingField.body.errors).to.have.lengthOf(1);
        expect(missingField.body.errors[0].path).to.equal('/body/animal/breed');
      });
    });
  });
}
