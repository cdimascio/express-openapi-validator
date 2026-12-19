import { DataValidateFunction } from 'ajv/dist/types';
import ajvType from 'ajv/dist/vocabularies/jtd/type';
import addFormats from 'ajv-formats';
import { formats } from './formats';
import { AjvInstance, OpenAPIV3, Options, SerDes } from '../types';
import * as traverse from 'json-schema-traverse';
import { factoryAjv } from './factory';

type Document = OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1;

// Only operations with a second parameter check need to hold back transformed
// values. Keep the assignments on this request's validation data.
export const pendingConversions = Symbol('pendingConversions');

export function compileWrapper(ajv: AjvInstance, schema: object, doc: Document) {
  // Fragments resolve from the anonymous wrapper. Expose the transformed
  // document to pointer lookup without re-indexing every path and resource
  // for each operation. createValidationAjv has already indexed them once.
  // Local anchors belong to each anonymous root. Ajv needs to discover
  // them again when compiling a wrapper that can reference those anchors.
  const localRefs = ajv.schemas['']?.localRefs;
  const enumerable = !localRefs || Object.keys(localRefs).length > 0;
  Object.defineProperties(schema, {
    paths: { value: doc.paths, enumerable },
    components: { value: doc.components, enumerable },
  });
  try {
    return ajv.compile(schema);
  } finally {
    ajv.removeSchema(schema);
  }
}

interface SerDesSchema extends Partial<SerDes> {
  kind?: 'req' | 'res';
}

export function createRequestAjv(
  openApiSpec: Document,
  options: Options = {},
): AjvInstance {
  // Clean before preprocessing clones the response document. Validation
  // consumes these processed documents and need not walk them again.
  traverse(openApiSpec, { allKeys: true }, (schema) => {
    if ('x-stoplight' in schema) delete schema['x-stoplight'];
  });
  const ajv = createAjv(openApiSpec, options);
  // Preprocessing and multipart lookup also inspect non-schema objects.
  // Only expose schema components for compilation in these consumers.
  const schemas = openApiSpec.components?.schemas ?? {};
  for (const [id, schema] of Object.entries(schemas)) {
    ajv.addSchema(schema, `#/components/schemas/${id}`);
  }
  return ajv;
}

export function createValidationAjv(
  openApiSpec: Document,
  options: Options,
  direction: 'request' | 'response' | 'constraints',
): AjvInstance {
  const ajv = createAjv(openApiSpec, options, direction !== 'response');
  if (direction === 'constraints' && options.serDesMap) {
    // The target validation already ran its deserializers.
    ajv.removeKeyword('x-eov-req-serdes').addKeyword('x-eov-req-serdes');
  }
  // Component pointers are fragments of the transformed document. Registering
  // each as a separate root makes nested references relative to the component.
  const { paths, components } = openApiSpec;
  // Draft-04 treats any "id" along a pointer as a URI, including a schema
  // named "id" in an OpenAPI dictionary. OpenAPI 3.0 does not support the
  // draft-04 id keyword. Keep the draft vocabulary and avoid that collision.
  if (ajv.opts.schemaId === 'id') {
    ajv.opts.schemaId = '$id';
  }
  ajv.addSchema({ paths, components }, '');

  return ajv;
}

function createAjv(
  openApiSpec: Document,
  options: Options = {},
  request = true,
): AjvInstance {
  const { ajvFormats, ...ajvOptions } = options;

  const ajv = factoryAjv(openApiSpec.openapi, {
    ...ajvOptions,
    // Anonymous operation wrappers must never replace the local reference root.
    addUsedSchema: false,
    formats
  })

  // Formats will overwrite existing validation,
  // so set in order of least->most important.
  if (options.serDesMap) {
    for (const serDesFormat of Object.keys(options.serDesMap)) {
      ajv.addFormat(serDesFormat, true);
    }
  }
  for (const [formatName, formatValidation] of Object.entries(formats)) {
    ajv.addFormat(formatName, formatValidation);
  }
  if (ajvFormats) {
    addFormats(ajv, ajvFormats);
  }
  for (let [formatName, formatDefinition] of Object.entries(options.formats)) {
    ajv.addFormat(formatName, formatDefinition);
  }

  if (options.serDesMap) {
    // Alias for `type` that can execute AFTER x-eov-res-serdes
    // There is a `type` keyword which this is positioned "next to",
    // as well as high-level type assertion that runs before any keywords.
    ajv.addKeyword({
      ...ajvType,
      keyword: 'x-eov-type',
      before: 'type',
    });
  }

  if (request) {
    if (options.serDesMap) {
      ajv.addKeyword({
        keyword: 'x-eov-req-serdes',
        modifying: true,
        errors: true,
        // Deserialization occurs AFTER all string validations
        post: true,
        compile: (sch: SerDesSchema, p, it) => {
          const validate: DataValidateFunction = (data, ctx) => {
            if (typeof data !== 'string') {
              // Either null (possibly allowed, defer to nullable validation)
              // or already failed string validation (no need to throw additional internal errors).
              return true;
            }
            try {
              const value = sch.deserialize(data);
              const pending = ctx.rootData?.[pendingConversions];
              if (pending) {
                pending.push(() => {
                  ctx.parentData[ctx.parentDataProperty] = value;
                });
              } else {
                ctx.parentData[ctx.parentDataProperty] = value;
              }
            } catch (e) {
              validate.errors = [
                {
                  keyword: 'serdes',
                  instancePath: ctx.instancePath,
                  schemaPath: it.schemaPath.str,
                  message: e.message || `format is invalid`,
                  params: { 'x-eov-req-serdes': ctx.parentDataProperty },
                },
              ];
              return false;
            }

            return true;
          };
          return validate;
        },
      });
    }
    ajv.removeKeyword('readOnly');
    ajv.addKeyword({
      keyword: 'readOnly',
      errors: true,
      compile: (sch, p, it) => {
        if (sch) {
          const validate: DataValidateFunction = (data, ctx) => {
            if (options.removeAdditional == true || options.removeAdditional == "all" || options.removeAdditional == "failing") {
              // Remove readonly properties in request
              delete ctx.parentData[ctx.parentDataProperty];
              return true;
            }
            else {
              const isValid = data == null;
              if (!isValid) {
                validate.errors = [
                  {
                    keyword: 'readOnly',
                    instancePath: ctx.instancePath,
                    schemaPath: it.schemaPath.str,
                    message: `is read-only`,
                    params: { writeOnly: ctx.parentDataProperty },
                  },
                ];
              }
              return false;
            }
          };
          return validate;
        }

        return () => true;
      },
    });
  } else {
    // response
    if (options.serDesMap) {
      ajv.addKeyword({
        keyword: 'x-eov-res-serdes',
        modifying: true,
        errors: true,
        // Serialization occurs BEFORE type validations
        before: 'x-eov-type',
        compile: (sch: SerDesSchema, p, it) => {
          const validate: DataValidateFunction = (data, ctx) => {
            if (typeof data === 'string') return true;
            try {
              ctx.parentData[ctx.parentDataProperty] = sch.serialize(data);
            } catch (e) {
              validate.errors = [
                {
                  keyword: 'serdes',
                  instancePath: ctx.instancePath,
                  schemaPath: it.schemaPath.str,
                  message: `format is invalid`,
                  params: { 'x-eov-res-serdes': ctx.parentDataProperty },
                },
              ];
              return false;
            }

            return true;
          };
          return validate;
        },
      });
    }
    ajv.removeKeyword('writeOnly');
    ajv.addKeyword({
      keyword: 'writeOnly',
      schemaType: 'boolean',
      errors: true,
      compile: (sch, p, it) => {
        if (sch) {
          const validate: DataValidateFunction = (data, ctx) => {
            if (options.removeAdditional == true || options.removeAdditional == "all" || options.removeAdditional == "failing") {
              // Remove readonly properties in request
              delete ctx.parentData[ctx.parentDataProperty];
              return true;
            }
            else {
              const isValid = data == null;
              if (!isValid) {
                validate.errors = [
                  {
                    keyword: 'writeOnly',
                    instancePath: ctx.instancePath,
                    schemaPath: it.schemaPath.str,
                    message: `is write-only`,
                    params: {writeOnly: ctx.parentDataProperty},
                  },
                ];
              }
              return false;
            }
          };
          return validate;
        }

        return () => true;
      },
    });
  }

  return ajv;
}
