import Ajv from 'ajv';
import * as cloneDeep from 'lodash.clonedeep';
import {
  compileWrapper,
  createRequestAjv,
  createValidationAjv,
  removeStoplight,
} from '../../framework/ajv';
import {
  AjvInstance,
  OpenAPIV3,
  Options,
  ValidateResponseOpts,
} from '../../framework/types';
import { projectRequired } from './schema.composition';
import { localTarget, Schema, SchemaIndex } from './schema.traverser';

type Document = OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1;
type Parameter = OpenAPIV3.ParameterObject | OpenAPIV3.ReferenceObject;

export const httpMethods = new Set([
  'get',
  'put',
  'post',
  'delete',
  'options',
  'head',
  'patch',
  'trace',
]);

// These annotations do not change validation. In particular a description
// alone must not disable a referenced body's discriminator or binary parser.
const annotations = new Set([
  '$ref',
  'title',
  'description',
  'example',
  'examples',
  'deprecated',
  'externalDocs',
  'xml',
]);

export class SchemaPreprocessor {
  private readonly is31: boolean;
  private ajv?: Ajv;
  private constraints?: AjvInstance;
  private defaults?: AjvInstance;
  private hasDeserializers = false;
  private readonly resolved = new Map<string, unknown>();

  constructor(
    private readonly apiDoc: Document,
    private readonly options: Options,
    private readonly responseOpts: ValidateResponseOpts,
  ) {
    this.is31 = apiDoc.openapi.startsWith('3.1.');
  }

  private validator() {
    return (this.ajv ??= createRequestAjv(this.apiDoc, this.options));
  }

  public preProcess() {
    removeStoplight(this.apiDoc);
    const { roots, bodies, parameters } = this.collectSchemas();
    // Clone both together to preserve aliases between the document and its roots.
    const response = this.responseOpts
      ? cloneDeep({ doc: this.apiDoc, roots, parameters })
      : null;
    this.prepare(this.apiDoc, roots, parameters, 'readOnly');
    if (response)
      this.prepare(
        response.doc,
        response.roots,
        response.parameters,
        'writeOnly',
      );
    for (const body of bodies) this.processDiscriminator(body);
    return { apiDoc: this.apiDoc, apiDocRes: response?.doc ?? null };
  }

  private prepare(
    doc: Document,
    roots: Schema[],
    parameters: Parameter[],
    direction: 'readOnly' | 'writeOnly',
  ) {
    const index = new SchemaIndex(doc, this.is31);
    for (const parameter of parameters) index.protect(parameter);
    for (const root of roots) index.add(root);
    for (const schema of index.nodes) {
      removeExamples(schema);
      // OAS 3.0 nullable only modifies a local type. Ajv rejects it
      // without one, even when false. Leave other constraints intact.
      if (!this.is31 && schema.type === undefined && 'nullable' in schema)
        delete schema.nullable;
    }
    for (const schema of index.transforms)
      this.handleSerDes(schema, index, direction === 'writeOnly');
    projectRequired(index, direction);
  }

  private resolve<T>(value: T | OpenAPIV3.ReferenceObject): T {
    const ref = value?.['$ref'];
    if (!ref) return value as T;
    if (!this.resolved.has(ref)) {
      const target =
        localTarget(this.apiDoc, ref) ??
        this.validator().getSchema(ref)?.schema;
      this.resolved.set(ref, target);
    }
    return this.resolved.get(ref) as T;
  }

  private resolveSchema(schema: Schema): Schema {
    if (
      this.is31 &&
      schema?.$ref &&
      Object.keys(schema).some((key) => !annotations.has(key))
    )
      return schema;
    return this.resolve<Schema>(schema);
  }

  private collectSchemas() {
    const roots: Schema[] = [];
    const parameters: Parameter[] = [];
    const bodies = new Set<Schema>();
    const components = this.apiDoc.components;
    if (components) delete components.examples;
    const schemas = components?.schemas ?? {};
    // Keep component aliases intact until operation roots have been read.
    // Collapsing an extra hop can enable discriminator defaults on an
    // operation that historically used ordinary union validation.
    const aliases = new Map<string, Schema>();
    for (const [name, value] of Object.entries(schemas)) {
      const schema = this.resolveSchema(value);
      if (schema !== value) aliases.set(name, schema);
      roots.push(schema);
    }

    // Headers are documentation-only here. Use a separate index so walking
    // their schemas cannot affect body projections or enable codecs.
    let headerSchemas: SchemaIndex;
    const cleanHeaders = (headers: OpenAPIV3.ResponseObject['headers']) => {
      for (const name in headers) {
        if (!Object.prototype.hasOwnProperty.call(headers, name)) continue;
        const header = headers[name];
        if ('$ref' in header) continue;
        headerSchemas ??= new SchemaIndex(this.apiDoc, this.is31);
        removeParameterExamples(header, headerSchemas);
      }
    };
    // Clean reusable definitions in place without replacing references.
    if (components?.headers) cleanHeaders(components.headers);
    if (components?.parameters) {
      for (const parameter of Object.values(components.parameters)) {
        if (!('$ref' in parameter)) removeParameterExamples(parameter);
      }
    }

    const collectContent = (
      content: OpenAPIV3.RequestBodyObject['content'],
      request = false,
    ) => {
      for (const type in content) {
        if (!Object.prototype.hasOwnProperty.call(content, type)) continue;
        const media = content[type];
        removeExamples(media);
        if (media?.encoding) {
          for (const encoding of Object.values(media.encoding)) {
            if (encoding.headers) cleanHeaders(encoding.headers);
          }
        }
        if (!media?.schema) continue;
        const original = media.schema;
        const schema = this.resolveSchema(original);
        if (!schema) continue;
        media.schema = schema as OpenAPIV3.SchemaObject;
        roots.push(schema);
        if (request && (schema === original || !schema.$ref))
          bodies.add(schema);
      }
    };

    for (const [path, item] of Object.entries(this.apiDoc.paths ?? {})) {
      const pathItem = this.resolve<OpenAPIV3.PathItemObject>(item);
      this.apiDoc.paths[path] = pathItem;
      for (const method of Object.keys(pathItem)) {
        if (!httpMethods.has(method)) continue;
        const op = pathItem[method] as OpenAPIV3.OperationObject;
        inheritParameters(op, pathItem.parameters);
        if (op.requestBody) {
          op.requestBody = this.resolve<OpenAPIV3.RequestBodyObject>(
            op.requestBody,
          );
          collectContent(op.requestBody?.content, true);
        }
        for (const [code, response] of Object.entries(op.responses ?? {})) {
          const resolved = this.resolve<OpenAPIV3.ResponseObject>(response);
          if (!resolved) continue;
          op.responses[code] = resolved;
          if (resolved.headers) cleanHeaders(resolved.headers);
          collectContent(resolved.content);
        }
        for (const parameter of op.parameters ?? []) {
          parameters.push(parameter);
          if ('$ref' in parameter) continue;
          removeParameterExamples(parameter);
          // Parameter decoding handles references independently.
          const schema = parameter.schema;
          if (schema && !('$ref' in schema)) roots.push(schema);
        }
      }
    }
    if (headerSchemas) {
      for (const schema of headerSchemas.nodes) removeExamples(schema);
    }
    for (const [name, schema] of aliases)
      schemas[name] = schema as OpenAPIV3.SchemaObject;
    return { roots, bodies, parameters };
  }

  private processDiscriminator(schema: Schema) {
    if (schema['_discriminator']) return;
    const target =
      schema.$ref && !schema.$id ? this.resolve<Schema>(schema) : schema;
    // The legacy walker did not dispatch through an allOf. Keep these
    // schemas on the ordinary Ajv path, including its default behavior.
    if (!target?.discriminator?.propertyName || target.$ref || target.allOf)
      return;
    const { oneOf, anyOf, discriminator } = target;
    const alternatives = oneOf ?? anyOf;
    if (!alternatives) return;

    const options: { option: string; ref: string }[] = [];
    const validators = Object.create(null);
    for (const branch of alternatives) {
      if (!branch || typeof branch !== 'object' || !('$ref' in branch))
        continue;
      const ref = branch.$ref.split('/components/schemas/')[1];
      const mapping = discriminator.mapping ?? {};
      const keys = Object.keys(mapping).filter(
        (key) => mapping[key] === branch.$ref,
      );
      if (!keys.length && ref) keys.push(ref);
      if (!keys.length) continue;
      // The first referenced branch historically inherited the parent
      // property transforms. Preserve that policy independently of which
      // parent assertions must hold (all of them, for every branch).
      const selected =
        !options.length && target.properties
          ? { allOf: [branch, { properties: target.properties }] }
          : { allOf: [branch] };
      let wire: Schema = { ...target, [oneOf ? 'oneOf' : 'anyOf']: [branch] };
      if (target !== schema) {
        const { $ref, allOf = [], ...siblings } = schema;
        wire = { ...siblings, allOf: [wire, ...allOf] };
      }
      const validate = this.checkSelection(selected, wire);
      for (const option of keys) {
        options.push({ option, ref });
        validators[option] = validate;
      }
    }
    if (options.length) {
      Object.defineProperty(schema, '_discriminator', {
        value: { validators, options, property: discriminator.propertyName },
      });
    }
  }

  // Defaults can satisfy a parent requirement or violate a parent limit.
  // Check that wire value before converting it. Never queue assignments
  // from nested alternatives: a rejected branch could still contribute one.
  private checkSelection(selected: Schema, wire: Schema) {
    const transform = this.validator().compile(selected);
    const union = wire.oneOf ? 'oneOf' : 'anyOf';
    if (
      Object.keys(wire).every((key) => key === 'discriminator' || key === union)
    )
      return transform;

    // Without converters the normal selected validator already produces
    // wire data. Avoid compiling or executing an extra validator.
    if (this.hasDeserializers)
      this.defaults ??= createValidationAjv(
        this.apiDoc,
        this.options,
        'constraints',
      );
    this.constraints ??= createValidationAjv(
      this.apiDoc,
      {
        ...this.options,
        useDefaults: false,
        coerceTypes: false,
        removeAdditional: false,
      },
      'constraints',
    );
    const normalize = this.defaults
      ? compileWrapper(this.defaults, selected, this.apiDoc)
      : transform;
    const check = compileWrapper(this.constraints, wire, this.apiDoc);
    function validate(data: unknown) {
      const valid =
        normalize(data) &&
        check(data) &&
        (normalize === transform || transform(data));
      validate.errors = normalize.errors ?? check.errors ?? transform.errors;
      return valid;
    }
    validate.errors = null;
    return validate;
  }

  // Keep the wire type check after response serialization and before request
  // deserialization. The matching Ajv keywords live in framework/ajv.
  private handleSerDes(schema: Schema, index: SchemaIndex, response: boolean) {
    const type = schema.type;
    if (!schema.format) return;
    if (type !== 'string') {
      // Only enable new conversions on the response copy. Request bodies
      // must retain their wire values through composition and uniqueItems.
      if (
        !response ||
        !this.is31 ||
        !Array.isArray(type) ||
        !this.options.serDesMap?.[schema.format]?.serialize ||
        !type.includes('string') ||
        !type.every((t) => t === 'string' || t === 'null') ||
        // A failed alternative cannot roll back response writes.
        index.unresolvedAlternative ||
        index.alternatives.has(schema)
      )
        return;
      schema['x-eov-res-string'] = { type };
      if ('nullable' in schema) {
        schema['x-eov-res-string'].nullable = schema.nullable;
        delete schema.nullable;
      }
      delete schema.type;
      return;
    }

    const codecs = this.options.serDesMap?.[schema.format];
    if (!codecs) return;
    schema['x-eov-type'] = schema.type;
    // Ajv requires an explicit type for nullable, including nullable: false.
    if ('nullable' in schema)
      Object.assign(schema, {
        type: ['string', 'number', 'boolean', 'object', 'array'],
      });
    else delete schema.type;
    if (codecs.deserialize) {
      this.hasDeserializers = true;
      schema['x-eov-req-serdes'] = codecs;
    }
    if (codecs.serialize) schema['x-eov-res-serdes'] = codecs;
  }
}

function removeExamples(value: { example?: unknown; examples?: unknown }) {
  if (!value || typeof value !== 'object') return;
  if ('example' in value) delete value.example;
  if ('examples' in value) delete value.examples;
}

function removeParameterExamples(
  parameter: OpenAPIV3.ParameterObject | OpenAPIV3.HeaderObject,
  headerSchemas?: SchemaIndex,
) {
  removeExamples(parameter);
  headerSchemas?.add(parameter.schema, undefined, false);
  if (!parameter.content) return;
  for (const type in parameter.content) {
    if (!Object.prototype.hasOwnProperty.call(parameter.content, type)) continue;
    const media = parameter.content[type];
    removeExamples(media);
    headerSchemas?.add(media.schema, undefined, false);
  }
}

function inheritParameters(
  operation: OpenAPIV3.OperationObject,
  parameters: Parameter[] = [],
) {
  if (!parameters.length || operation.parameters === parameters) return;
  operation.parameters ??= [];
  for (const param of parameters) {
    if (
      !operation.parameters.some((existing) =>
        '$ref' in existing
          ? existing.$ref === param['$ref']
          : existing.name === param['name'],
      )
    ) {
      operation.parameters.push(param);
    }
  }
}
