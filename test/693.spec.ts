import * as express from 'express';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { expect } from 'chai';
import * as request from 'supertest';
import * as OpenApiValidator from '../src';
import { OpenAPIV3, OpenApiValidatorOpts } from '../src/framework/types';

const schema: OpenAPIV3.SchemaObject = {
  type: 'object',
  properties: {
    avatar: { type: 'string', format: 'binary' },
    attachment: { type: 'string', format: 'binary' },
    photos: {
      type: 'array',
      items: { type: 'string', format: 'binary' },
    },
  },
};

function appFor(
  version: string,
  contentType: string,
  opts: Partial<OpenApiValidatorOpts> = {},
) {
  const body: OpenAPIV3.RequestBodyObject = {
    content: {
      'multipart/form-data': {
        schema,
        encoding: {
          avatar: { contentType },
          photos: { contentType: 'image/*' },
        },
      },
    },
  };
  const apiSpec = {
    openapi: version,
    info: { title: 'uploads', version: '1.0.0' },
    paths: {
      '/upload': {
        post: { requestBody: body, responses: { 200: { description: 'OK' } } },
      },
      '/referenced': {
        post: {
          requestBody: { $ref: '#/components/requestBodies/Upload' },
          responses: { 200: { description: 'OK' } },
        },
      },
    },
    components: { requestBodies: { Upload: body } },
  } as OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1;
  const app = express();
  app.use(OpenApiValidator.middleware({ apiSpec, ...opts }));
  app.post(['/upload', '/referenced'], (req, res) => {
    res.json((req.files as Express.Multer.File[]).map((f) => f.mimetype));
  });
  app.use((err, req, res, next) =>
    res
      .status(err.status ?? 500)
      .json({ message: err.message, errors: err.errors }),
  );
  return app;
}

const file = Buffer.from('test fixture, not an actual image');

for (const version of ['3.0.3', '3.1.0']) {
  describe(`#693 - multipart file content type (${version})`, () => {
    it('accepts the declared content type and rejects a different one', async () => {
      const app = appFor(version, 'image/jpeg');
      await request(app)
        .post('/upload')
        .attach('avatar', file, {
          filename: 'avatar.jpg',
          contentType: 'image/jpeg',
        })
        .expect(200, ['image/jpeg']);
      const result = await request(app)
        .post('/upload')
        .attach('avatar', file, {
          filename: 'avatar.png',
          contentType: 'image/png',
        })
        .expect(400);
      expect(result.body.message).to.include('avatar');
    });
    it('checks referenced request bodies and alternative media types', async () => {
      const app = appFor(version, 'image/jpeg, image/png');
      await request(app)
        .post('/referenced')
        .attach('avatar', file, {
          filename: 'avatar.png',
          contentType: 'image/png',
        })
        .expect(200, ['image/png']);
      await request(app)
        .post('/referenced')
        .attach('avatar', file, {
          filename: 'avatar.txt',
          contentType: 'text/plain',
        })
        .expect(400);
    });
    it('accepts matching wildcards and rejects nonmatching parts in arrays', async () => {
      const app = appFor(version, 'image/jpeg');
      await request(app)
        .post('/upload')
        .attach('photos', file, { filename: 'a.png', contentType: 'image/png' })
        .attach('photos', file, {
          filename: 'b.jpg',
          contentType: 'image/jpeg',
        })
        .expect(200, ['image/png', 'image/jpeg']);
      await request(app)
        .post('/upload')
        .attach('photos', file, { filename: 'a.png', contentType: 'image/png' })
        .attach('photos', file, {
          filename: 'b.txt',
          contentType: 'text/plain',
        })
        .expect(400);
    });
    it('does not constrain files without an explicit encoding', async () => {
      const app = appFor(version, 'image/jpeg');
      await request(app)
        .post('/upload')
        .attach('attachment', file, {
          filename: 'notes.txt',
          contentType: 'text/plain',
        })
        .expect(200, ['text/plain']);
    });
    it('still invokes a custom fileFilter for matching files', async () => {
      let calls = 0;
      const app = appFor(version, 'image/jpeg', {
        fileUploader: {
          fileFilter: (_req, _file, cb) => {
            calls++;
            cb(null, false);
          },
        },
      });
      await request(app)
        .post('/upload')
        .attach('avatar', file, {
          filename: 'avatar.jpg',
          contentType: 'image/jpeg',
        })
        .expect(200, []);
      expect(calls).to.equal(1);
      await request(app)
        .post('/upload')
        .attach('avatar', file, {
          filename: 'avatar.png',
          contentType: 'image/png',
        })
        .expect(400);
      expect(calls).to.equal(1);
    });
    it('accepts case-insensitive types and a catch-all media range', async () => {
      const app = appFor(version, 'IMAGE/JPEG');
      await request(app)
        .post('/upload')
        .attach('avatar', file, {
          filename: 'avatar.jpg',
          contentType: 'image/jpeg',
        })
        .expect(200, ['image/jpeg']);
      await request(appFor(version, '*/*'))
        .post('/upload')
        .attach('avatar', file, {
          filename: 'avatar.txt',
          contentType: 'text/plain',
        })
        .expect(200, ['text/plain']);
    });
    it('does not leave stored files when a later part is invalid', async () => {
      const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'eov-693-'));
      try {
        const app = appFor(version, 'image/jpeg', { fileUploader: { dest } });
        await request(app)
          .post('/upload')
          .attach('attachment', file, {
            filename: 'ok.txt',
            contentType: 'text/plain',
          })
          .attach('avatar', file, {
            filename: 'bad.png',
            contentType: 'image/png',
          })
          .expect(400);
        expect(fs.readdirSync(dest)).to.deep.equal([]);
      } finally {
        fs.rmSync(dest, { recursive: true, force: true });
      }
    });
    it('does not validate when request validation is disabled', async () => {
      const app = appFor(version, 'image/jpeg', { validateRequests: false });
      await request(app)
        .post('/upload')
        .attach('avatar', file, {
          filename: 'avatar.png',
          contentType: 'image/png',
        })
        .expect(200, ['image/png']);
    });
  });
}
