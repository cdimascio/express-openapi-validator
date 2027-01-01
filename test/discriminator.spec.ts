import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';
import { expect } from 'chai';
import * as request from 'supertest';
import { createApp } from './common/app';
import { AppWithServer } from './common/app.common';

type Op =
  | {
      type: 'create_screen';
      data: {
        key: string;
        titleTranslationKey: string;
        type: 'normal' | 'intermediate';
        step?: string;
        descriptionTranslationKey?: string;
        description?: string;
      };
    }
  | {
      type: 'update_screen';
      data: {
        id: string;
        props: {
          key?: string;
          titleTranslationKey?: string;
          type?: 'normal' | 'intermediate';
          step: string | null;
          descriptionTranslationKey?: string;
          description?: string;
        };
      };
    }
  | {
      type: 'create_question';
      data: {
        key: string;
        titleTranslationKey: string;
        uiElementType: string;
        valueType: string;
      };
    }
  | {
      type: 'update_question';
      data: {
        id: string;
        props: {
          key?: string;
          titleTranslationKey?: string;
          uiElementType?: string;
          valueType?: string;
        };
      };
    };

const postOps = (app: any, op: Op) =>
  request(app)
    .post(`${app.basePath}/operations`)
    .set('content-type', 'application/json')
    .send({ operations: [op] })
    .expect(204);

describe('Operation discriminator', () => {
  let app: AppWithServer;

  before(async () => {
    const apiSpec = path.join('test', 'resources', 'discriminator.yaml');
    app = await createApp(
      { apiSpec, validateRequests: { discriminator: true, allErrors: true } },
      3001,
      (app) => {
        app.post(`${app.basePath}/operations`, (req, res) => {
          res.status(204).send();
        });
      },
    );
  });

  after(() => {
    app.server.close();
  });

  describe('/operations', () => {
    const cases: Array<[string, Op]> = [
      [
        'create_screen',
        {
          type: 'create_screen',
          data: {
            key: 'test_screen',
            titleTranslationKey: 'screen.test.title',
            type: 'normal',
            step: 'step1',
          },
        },
      ],
      [
        'update_screen',
        {
          type: 'update_screen',
          data: {
            id: '550e8400-e29b-41d4-a716-446655440000',
            props: {
              key: 'updated_screen',
              titleTranslationKey: 'screen.updated.title',
              type: 'intermediate',
              step: 'step2',
            },
          },
        },
      ],
      [
        'create_question',
        {
          type: 'create_question',
          data: {
            key: 'test_question',
            titleTranslationKey: 'question.test.title',
            uiElementType: 'input',
            valueType: 'string',
          },
        },
      ],
      [
        'update_question',
        {
          type: 'update_question',
          data: {
            id: '550e8400-e29b-41d4-a716-446655440000',
            props: {
              key: 'updated_question',
              titleTranslationKey: 'question.updated.title',
              uiElementType: 'checkbox',
              valueType: 'boolean',
            },
          },
        },
      ],
    ];

    for (const [name, op] of cases) {
      it(`should return 204 for valid ${name} operation`, async function () {
        const res = await postOps(app, op);
        expect(res.status).to.equal(204);
      });
    }

    it('should return 400 for invalid discriminator type', async () =>
      request(app)
        .post(`${app.basePath}/operations`)
        .set('content-type', 'application/json')
        .send({
          operations: [
            {
              type: 'invalid_operation',
              data: {
                key: 'test',
                titleTranslationKey: 'test',
                type: 'normal',
                step: 'step1',
              },
            },
          ],
        })
        .expect(400)
        .then((r) => {
          expect(r.body.errors).to.have.lengthOf(1);

          const [error] = r.body.errors;

          expect(error.path).to.include('/body/operations/0');
          expect(error.message).to.match(
            /value of tag "type" must be in oneOf/,
          );
          expect(error.errorCode).to.equal('discriminator.openapi.validation');
        }));

    it('should return 400 for create_screen operation with missing required fields', async () =>
      request(app)
        .post(`${app.basePath}/operations`)
        .set('content-type', 'application/json')
        .send({
          operations: [
            {
              type: 'create_screen',
              data: {
                key: 'test_screen',
                // missing titleTranslationKey, type, step
              },
            },
          ],
        })
        .expect(400)
        .then((r) => {
          const expected = [
            {
              path: '/body/operations/0/data/titleTranslationKey',
              message: "must have required property 'titleTranslationKey'",
              errorCode: 'required.openapi.validation',
            },
            {
              path: '/body/operations/0/data/type',
              message: "must have required property 'type'",
              errorCode: 'required.openapi.validation',
            },
            {
              path: '/body/operations/0/data/step',
              message: "must have required property 'step'",
              errorCode: 'required.openapi.validation',
            },
          ];

          const errors = r.body.errors.map(({ path, message, errorCode }) => ({
            path,
            message,
            errorCode,
          }));

          expect(errors).to.have.lengthOf(expected.length);
          expect(errors).to.have.deep.members(expected);
        }));
  });
});

describe('Operation discriminator with mapping', () => {
  let app: AppWithServer;

  before(async () => {
    const doc = yaml.load(
      fs.readFileSync(path.join('test', 'resources', 'discriminator.yaml'), 'utf8'),
    ) as any;
    doc.components.schemas.Operation.discriminator.mapping = {
      create_screen: '#/components/schemas/CreateScreenOperation',
      update_screen: '#/components/schemas/UpdateScreenOperation',
      create_question: '#/components/schemas/CreateQuestionOperation',
      update_question: '#/components/schemas/UpdateQuestionOperation',
    };
    app = await createApp(
      { apiSpec: doc, validateRequests: { discriminator: true, allErrors: true } },
      3002,
      (app) => {
        app.post(`${app.basePath}/operations`, (req, res) => {
          res.status(204).send();
        });
      },
    );
  });

  after(() => {
    app?.server.close();
  });

  it('should validate nested discriminator schemas that define a mapping', async () => {
    const res = await postOps(app, {
      type: 'create_screen',
      data: {
        key: 'test_screen',
        titleTranslationKey: 'screen.test.title',
        type: 'normal',
        step: 'step1',
      },
    });
    expect(res.status).to.equal(204);
  });

  it('should still reject invalid discriminator values when mapping is present', async () =>
    request(app)
      .post(`${app.basePath}/operations`)
      .set('content-type', 'application/json')
      .send({
        operations: [
          {
            type: 'invalid_operation',
            data: {
              key: 'test',
              titleTranslationKey: 'test',
              type: 'normal',
              step: 'step1',
            },
          },
        ],
      })
      .expect(400)
      .then((r) => {
        expect(r.body.errors).to.have.lengthOf(1);
        expect(r.body.errors[0].errorCode).to.equal(
          'discriminator.openapi.validation',
        );
      }));

  it('should preserve top-level body discriminator mapping when discriminator option is enabled', async () => {
    const topLevelDoc = {
      openapi: '3.0.0',
      info: { title: 'Top-level Discriminator Mapping API', version: '1.0.0' },
      servers: [{ url: '/v1' }],
      paths: {
        '/mapped-pets': {
          post: {
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/Pet' },
                },
              },
            },
            responses: { '204': { description: 'No Content' } },
          },
        },
      },
      components: {
        schemas: {
          Pet: {
            oneOf: [
              { $ref: '#/components/schemas/DogSchema' },
              { $ref: '#/components/schemas/CatSchema' },
            ],
            discriminator: {
              propertyName: 'petType',
              mapping: {
                dog: '#/components/schemas/DogSchema',
                cat: '#/components/schemas/CatSchema',
              },
            },
          },
          DogSchema: {
            type: 'object',
            required: ['petType', 'bark'],
            properties: {
              petType: { type: 'string', enum: ['dog'] },
              bark: { type: 'boolean' },
            },
          },
          CatSchema: {
            type: 'object',
            required: ['petType', 'meow'],
            properties: {
              petType: { type: 'string', enum: ['cat'] },
              meow: { type: 'boolean' },
            },
          },
        },
      },
    };
    const topLevelApp = await createApp(
      {
        apiSpec: topLevelDoc as any,
        validateRequests: { discriminator: true, allErrors: true },
      },
      3003,
      (a) => {
        a.post(`${a.basePath}/mapped-pets`, (_req, res) => {
          res.status(204).send();
        });
      },
    );
    try {
      await request(topLevelApp)
        .post(`${topLevelApp.basePath}/mapped-pets`)
        .set('content-type', 'application/json')
        .send({ petType: 'dog', bark: true })
        .expect(204);

      await request(topLevelApp)
        .post(`${topLevelApp.basePath}/mapped-pets`)
        .set('content-type', 'application/json')
        .send({ petType: 'bird' })
        .expect(400);
    } finally {
      topLevelApp.server.close();
    }
  });

  const makeSharedDiscriminatorDoc = () => {
    const sharedDiscriminator = {
      propertyName: 'kind',
      mapping: {
        dog: '#/components/schemas/Dog',
        cat: '#/components/schemas/Cat',
      },
    };
    return {
      openapi: '3.0.0',
      info: { title: 'Shared Discriminator API', version: '1.0.0' },
      servers: [{ url: '/v1' }],
      paths: {
        '/pets-a': {
          post: {
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/PetA' },
                },
              },
            },
            responses: { '200': { description: 'OK' } },
          },
        },
        '/pets-b': {
          post: {
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/PetB' },
                },
              },
            },
            responses: { '200': { description: 'OK' } },
          },
        },
      },
      components: {
        schemas: {
          PetA: {
            oneOf: [
              { $ref: '#/components/schemas/Dog' },
              { $ref: '#/components/schemas/Cat' },
            ],
            discriminator: sharedDiscriminator,
          },
          PetB: {
            oneOf: [
              { $ref: '#/components/schemas/Dog' },
              { $ref: '#/components/schemas/Cat' },
            ],
            discriminator: sharedDiscriminator,
          },
          Dog: {
            type: 'object',
            required: ['kind', 'bark'],
            properties: {
              kind: { type: 'string', enum: ['dog'] },
              bark: { type: 'boolean' },
            },
          },
          Cat: {
            type: 'object',
            required: ['kind', 'meow'],
            properties: {
              kind: { type: 'string', enum: ['cat'] },
              meow: { type: 'boolean' },
            },
          },
        },
      },
    };
  };

  for (const [label, validateRequests, port] of [
    ['default settings', true, 3004],
    ['discriminator: true', { discriminator: true, allErrors: true }, 3005],
  ] as const) {
    it(`should support a shared discriminator object across two schemas and keep req.openapi.schema mapping (${label})`, async () => {
      const sharedApp = await createApp(
        {
          apiSpec: makeSharedDiscriminatorDoc() as any,
          validateRequests: validateRequests as any,
        },
        port,
        (a) => {
          const handler = (req: any, res: any) => {
            const schema = req.openapi?.schema?.requestBody?.content?.['application/json']?.schema;
            res.status(200).json({ mapping: schema?.discriminator?.mapping });
          };
          a.post(`${a.basePath}/pets-a`, handler);
          a.post(`${a.basePath}/pets-b`, handler);
        },
      );
      try {
        for (const route of ['/pets-a', '/pets-b']) {
          const res = await request(sharedApp)
            .post(`${sharedApp.basePath}${route}`)
            .set('content-type', 'application/json')
            .send({ kind: 'dog', bark: true })
            .expect(200);
          expect(res.body.mapping).to.deep.equal({
            dog: '#/components/schemas/Dog',
            cat: '#/components/schemas/Cat',
          });
        }
      } finally {
        sharedApp.server.close();
      }
    });
  }

  it('should preserve discriminator.mapping in req.openapi.schema when validateRequests is false', async () => {
    const disabledApp = await createApp(
      {
        apiSpec: makeSharedDiscriminatorDoc() as any,
        validateRequests: false,
      },
      3006,
      (a) => {
        a.post(`${a.basePath}/pets-a`, (req: any, res: any) => {
          const schema = req.openapi?.schema?.requestBody?.content?.['application/json']?.schema;
          res.status(200).json({ mapping: schema?.discriminator?.mapping });
        });
      },
    );
    try {
      const res = await request(disabledApp)
        .post(`${disabledApp.basePath}/pets-a`)
        .set('content-type', 'application/json')
        .send({ kind: 'dog', bark: true })
        .expect(200);
      expect(res.body.mapping).to.deep.equal({
        dog: '#/components/schemas/Dog',
        cat: '#/components/schemas/Cat',
      });
    } finally {
      disabledApp.server.close();
    }
  });
});
