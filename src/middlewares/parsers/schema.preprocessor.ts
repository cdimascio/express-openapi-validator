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

    if (components?.headers)
      components.headers = mapChanged(components.headers, cleanParameter);
    if (components?.parameters)
      components.parameters = mapChanged(components.parameters, cleanParameter);

    if (components?.responses)
      components.responses = mapChanged(components.responses, (response) =>
        '$ref' in response ? response : cleanHeaders(response),
      );

    const collectContent = (
      content: OpenAPIV3.RequestBodyObject['content'],
      request = false,
    ) => {
      for (const type in content) {
        if (!Object.prototype.hasOwnProperty.call(content, type)) continue;
        let media = content[type];
        removeExamples(media);
        if (media?.encoding) {
          const encoding = mapChanged(media.encoding, cleanHeaders);
          if (encoding !== media.encoding) {
            media = { ...media, encoding };
            content[type] = media;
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
        const responses = op.responses;
        for (const [code, response] of Object.entries(responses ?? {})) {
          // Extensions contain arbitrary data, even when a key is named headers.
          if (code.startsWith('x-')) continue;
          const resolved = this.resolve<OpenAPIV3.ResponseObject>(response);
          if (!resolved) continue;
          const cleaned = cleanHeaders(resolved);
          if (cleaned !== resolved && op.responses === responses)
            op.responses = { ...responses };
          op.responses[code] = cleaned;
          collectContent(resolved.content);
        }
        const params = op.parameters;
        for (let i = 0; i < (params?.length ?? 0); i++) {
          const parameter = cleanParameter(params[i]);
          if (parameter !== params[i]) {
            if (op.parameters === params) op.parameters = params.slice();
            op.parameters[i] = parameter;
          }
          parameters.push(parameter);
          if ('$ref' in parameter) continue;
          // Parameter decoding handles references independently.
          const schema = parameter.schema;
          if (schema && !('$ref' in schema)) roots.push(schema);
        }
      }
    }
    for (const [name, schema] of aliases)
      schemas[name] = schema as OpenAPIV3.SchemaObject;
    return { roots, bodies, parameters };
  }

  private inferSharedDiscriminatorProperty(
    alternatives: Schema[],
  ): string | undefined {
    if (alternatives.length < 2) return undefined;
    let shared: string | undefined;
    for (const branch of alternatives) {
      if (!branch || typeof branch !== 'object' || !('$ref' in branch)) {
        return undefined;
      }
      const resolved = this.resolve<Schema>(branch);
      if (
        !resolved ||
        resolved.$ref ||
        resolved.allOf ||
        !(resolved.oneOf || resolved.anyOf) ||
        !resolved.discriminator?.propertyName
      ) {
        return undefined;
      }
      if (shared === undefined) {
        shared = resolved.discriminator.propertyName;
      } else if (shared !== resolved.discriminator.propertyName) {
        return undefined;
      }
    }
    return shared;
  }

  private collectDiscriminatorEntries(
    target: Schema,
    propertyName: string,
    visited = new Set<Schema>(),
  ): {
    keys: string[];
    ref: string;
    leafBranch: OpenAPIV3.ReferenceObject;
    buildWire: (leaf: Schema) => Schema;
    parentProperties: Record<string, Schema>[];
  }[] {
    if (visited.has(target)) return [];
    const nextVisited = new Set(visited);
    nextVisited.add(target);

    const unionKey = target.oneOf ? 'oneOf' : 'anyOf';
    const alternatives = target[unionKey];
    if (!alternatives) return [];

    const mapping = target.discriminator?.mapping ?? {};
    const entries: {
      keys: string[];
      ref: string;
      leafBranch: OpenAPIV3.ReferenceObject;
      buildWire: (leaf: Schema) => Schema;
      parentProperties: Record<string, Schema>[];
    }[] = [];

    for (const branch of alternatives) {
      if (!branch || typeof branch !== 'object' || !('$ref' in branch))
        continue;
      const ref = branch.$ref.split('/components/schemas/')[1];
      const explicitKeys = Object.keys(mapping).filter(
        (key) => mapping[key] === branch.$ref || (ref && mapping[key] === ref),
      );

      if (!explicitKeys.length) {
        const resolvedBranch = this.resolve<Schema>(branch);
        if (
          resolvedBranch &&
          !nextVisited.has(resolvedBranch) &&
          !resolvedBranch.$ref &&
          !resolvedBranch.allOf &&
          (resolvedBranch.oneOf || resolvedBranch.anyOf) &&
          resolvedBranch.discriminator?.propertyName === propertyName
        ) {
          const subEntries = this.collectDiscriminatorEntries(
            resolvedBranch,
            propertyName,
            nextVisited,
          );
          for (const sub of subEntries) {
            entries.push({
              keys: sub.keys,
              ref: sub.ref,
              leafBranch: sub.leafBranch,
              buildWire: (leaf) => ({
                ...target,
                [unionKey]: [sub.buildWire(leaf)],
              }),
              parentProperties: target.properties
                ? [target.properties, ...sub.parentProperties]
                : sub.parentProperties,
            });
          }
          continue;
        }
      }

      const keys = explicitKeys.length ? explicitKeys : ref ? [ref] : [];
      if (!keys.length) continue;
      entries.push({
        keys,
        ref,
        leafBranch: branch as OpenAPIV3.ReferenceObject,
        buildWire: (leaf) => ({ ...target, [unionKey]: [leaf] }),
        parentProperties: target.properties ? [target.properties] : [],
      });
    }
    return entries;
  }

  private processDiscriminator(schema: Schema) {
    if (schema['_discriminator']) return;
    const target =
      schema.$ref && !schema.$id ? this.resolve<Schema>(schema) : schema;
    // The legacy walker did not dispatch through an allOf. Keep these
    // schemas on the ordinary Ajv path, including its default behavior.
    if (!target || target.$ref || target.allOf) return;
    const alternatives = target.oneOf ?? target.anyOf;
    if (!alternatives) return;
    const explicitProperty = target.discriminator?.propertyName;
    const propertyName =
      explicitProperty ?? this.inferSharedDiscriminatorProperty(alternatives);
    if (!propertyName) return;

    const entries = this.collectDiscriminatorEntries(target, propertyName);
    if (!entries.length) return;

    if (!explicitProperty) {
      const seenOptions = new Set<string>();
      for (const entry of entries) {
        for (const key of entry.keys) {
          if (seenOptions.has(key)) return;
          seenOptions.add(key);
        }
      }
    }

    const options: { option: string; ref: string }[] = [];
    const validators = Object.create(null);
    for (const entry of entries) {
      // The first referenced branch historically inherited the parent
      // property transforms. Preserve that policy independently of which
      // parent assertions must hold (all of them, for every branch).
      const selected =
        !options.length && entry.parentProperties.length
          ? {
              allOf: [
                entry.leafBranch,
                ...entry.parentProperties.map((properties) => ({ properties })),
              ],
            }
          : { allOf: [entry.leafBranch] };
      let wire: Schema = entry.buildWire(entry.leafBranch);
      if (target !== schema) {
        const { $ref, allOf = [], ...siblings } = schema;
        wire = { ...siblings, allOf: [wire, ...allOf] };
      }
      const validate = this.checkSelection(selected, wire);
      for (const option of entry.keys) {
        options.push({ option, ref: entry.ref });
        validators[option] = validate;
      }
    }
    if (options.length) {
      Object.defineProperty(schema, '_discriminator', {
        value: { validators, options, property: propertyName },
      });
    }
  }

  private isPureUnion(node: Schema): boolean {
    const union = node.oneOf ? 'oneOf' : node.anyOf ? 'anyOf' : null;
    if (!union) return false;
    if (
      !Object.keys(node).every(
        (key) => key === 'discriminator' || key === union,
      )
    )
      return false;
    const branch = node[union]?.[0];
    return !branch || '$ref' in branch || this.isPureUnion(branch);
  }

  // Defaults can satisfy a parent requirement or violate a parent limit.
  // Check that wire value before converting it. Never queue assignments
  // from nested alternatives: a rejected branch could still contribute one.
  private checkSelection(selected: Schema, wire: Schema) {
    const transform = this.validator().compile(selected);
    if (this.isPureUnion(wire)) return transform;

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

// Header and parameter objects can also be used as enum/default data.
// Copy only changed containers and leave header schemas entirely alone.
function mapChanged<T>(entries: Record<string, T>, clean: (value: T) => T) {
  let result = entries;
  for (const key in entries) {
    if (!Object.prototype.hasOwnProperty.call(entries, key)) continue;
    const value = entries[key];
    const cleaned = clean(value);
    if (cleaned === value) continue;
    if (result === entries) result = { ...entries };
    result[key] = cleaned;
  }
  return result;
}

function cleanHeaders<
  T extends OpenAPIV3.EncodingObject | OpenAPIV3.ResponseObject,
>(value: T): T {
  if (!value.headers) return value;
  const headers = mapChanged(value.headers, cleanParameter);
  return headers === value.headers ? value : { ...value, headers };
}

function cleanParameter<T extends Parameter | OpenAPIV3.HeaderObject>(
  value: T,
): T {
  if ('$ref' in value) return value;
  const result = withoutExamples(value as T & OpenAPIV3.HeaderObject);
  if (!value.content) return result;
  const content = mapChanged(value.content, withoutExamples);
  return content === value.content ? result : { ...result, content };
}

function withoutExamples<T extends { example?: unknown; examples?: unknown }>(
  value: T,
): T {
  if (!('example' in value || 'examples' in value)) return value;
  const { example, examples, ...rest } = value;
  return rest as T;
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
