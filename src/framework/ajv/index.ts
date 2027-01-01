import { _, getProperty, Name, not } from 'ajv/dist/compile/codegen';
import { resolveRef, SchemaEnv } from 'ajv/dist/compile';
import type { KeywordCxt } from 'ajv/dist/compile/validate';
import N from 'ajv/dist/compile/names';
import MissingRefError from 'ajv/dist/compile/ref_error';
import { schemaHasRulesButRef } from 'ajv/dist/compile/util';
import { AnySchemaObject, CodeKeywordDefinition, DataValidateFunction, DataValidationCxt } from 'ajv/dist/types';
import { DiscrError } from 'ajv/dist/vocabularies/discriminator/types';
import { localTarget } from '../../middlewares/parsers/schema.traverser';
import ajvType from 'ajv/dist/vocabularies/jtd/type';
import addFormats from 'ajv-formats';
import { formats } from './formats';
import { AjvInstance, OpenAPIV3, Options, SerDes } from '../types';
import * as traverse from 'json-schema-traverse';
import { factoryAjv } from './factory';

type Document = OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1;

// Only operations with a second parameter check, or a keyword that Ajv checks
// after a transformation, need to hold back transformed values. Keep the
// assignments on this request's validation data.
export const pendingConversions = Symbol('pendingConversions');

interface Conversion {
  context: DataValidationCxt;
  value: unknown;
  previous?: Conversion;
  items?: Conversion[];
  index: number;
}

// Keep transformed values separate from the inputs Ajv validates. The log
// lets a failed alternative undo just its own writes, including overwrites.
export class PendingConversions {
  private readonly latest = new Map<string, Conversion>();
  // Array indices are local to their parent. Avoid hashing an instance path
  // for every item, including repeated conversions of the same item.
  private arrays?: Map<object, Conversion[]>;
  private lastArray?: object;
  private lastItems?: Conversion[];
  private readonly log: Conversion[] = [];

  // Hide successful oneOf siblings, preserving any outer allOf chain.
  private readonly branches: { group: number; start: number }[] = [];

  enterBranch(group: number) {
    this.branches.push({ group, start: this.length });
  }

  leaveBranch() {
    this.branches.pop();
  }

  get length() {
    return this.log.length;
  }

  convert(ctx: DataValidationCxt, data: string, codec: SerDesSchema) {
    const { parentData, parentDataProperty } = ctx;
    let items: Conversion[];
    if (typeof parentDataProperty === 'number' && Array.isArray(parentData)) {
      // Ajv usually visits consecutive items from the same array.
      if (parentData !== this.lastArray) {
        this.arrays ??= new Map();
        this.lastArray = parentData;
        this.lastItems = this.arrays.get(parentData);
        if (!this.lastItems) {
          this.lastItems = [];
          this.arrays.set(parentData, this.lastItems);
        }
      }
      items = this.lastItems;
    }
    const previous = items
      ? items[parentDataProperty]
      : this.latest.get(ctx.instancePath);
    let visible = previous;
    for (let i = this.branches.length - 1; visible && i >= 0; i--) {
      const { group, start } = this.branches[i];
      while (visible && visible.index >= group && visible.index < start)
        visible = visible.previous;
    }
    const input = visible ? visible.value : data;
    // Direct deserialization only runs on strings, e.g. never on a Date.
    if (typeof input !== 'string') return;
    const entry = {
      context: ctx,
      value: codec.deserialize(input),
      previous,
      items,
      index: this.length,
    };
    this.log.push(entry);
    if (items) items[parentDataProperty] = entry;
    else this.latest.set(ctx.instancePath, entry);
  }

  rollback(length: number) {
    while (this.log.length > length) {
      const { context, previous, items } = this.log.pop();
      if (items) items[context.parentDataProperty] = previous;
      else if (previous) this.latest.set(context.instancePath, previous);
      else this.latest.delete(context.instancePath);
    }
  }

  apply() {
    // Visit conversions, not the full index range of sparse arrays.
    for (let i = 0; i < this.log.length; i++) {
      const entry = this.log[i];
      if (entry.previous) continue;
      const { context, items } = entry;
      const latest = items
        ? items[context.parentDataProperty]
        : this.latest.get(context.instancePath);
      const { parentData, parentDataProperty } = latest.context;
      // removeAdditional may have dropped the property since.
      if (parentDataProperty in parentData)
        parentData[parentDataProperty] = latest.value;
    }
  }
}

export function compileWrapper(ajv: AjvInstance, schema: object, doc: Document) {
  // Fragments resolve from the anonymous wrapper. Expose the transformed
  // document to pointer lookup without re-indexing every path and resource
  // for each operation. createValidationAjv has already indexed them once.
  exposeDocument(schema, doc);
  const root = ajv.schemas[''];
  if (root?.localRefs) {
    Object.defineProperties(schema, {
      anchors: { value: root.localRefs },
      $defs: { value: root.schema['$defs'] },
    });
  }
  try {
    return ajv.compile(schema);
  } finally {
    ajv.removeSchema(schema);
  }
}

function exposeDocument(root: object, doc: Document) {
  Object.defineProperties(root, {
    paths: { value: doc.paths },
    components: { value: doc.components },
  });
}

// A subschema of these keywords can fail while the whole schema is valid.
const alternatives = ['anyOf', 'oneOf', 'not', 'if', 'contains'];

// Drop the conversions that a failed subschema held back. Extend the code of
// the existing rules, so that they keep their place in Ajv's rule order.
function discardFailedConversions(ajv: AjvInstance) {
  for (const keyword of alternatives) {
    const rule = ajv.RULES.all[keyword];
    if (!rule || typeof rule === 'boolean') continue;
    const definition = rule.definition as CodeKeywordDefinition;
    const { code } = definition;
    definition.code = (cxt, ruleType) => {
      const { gen } = cxt;
      const key = gen.scopeValue('obj', { ref: pendingConversions });
      const pending = gen.const('pending', _`${N.rootData}?.[${key}]`);
      const group = keyword === 'oneOf'
        ? gen.const('group', _`${pending}?.length`)
        : undefined;
      const subschema = cxt.subschema;
      cxt.subschema = (application, valid) => {
        const held = gen.const('held', _`${pending}?.length`);
        if (group) gen.code(_`${pending}?.enterBranch(${group})`);
        const result = subschema.call(cxt, application, valid);
        if (group) gen.code(_`${pending}?.leaveBranch()`);
        gen.if(_`${pending} && ${not(valid)}`, () =>
          gen.code(_`${pending}.rollback(${held})`),
        );
        return result;
      };
      code(cxt, ruleType);
    };
  }
}

interface SerDesSchema extends Partial<SerDes> {
  kind?: 'req' | 'res';
}

export function removeStoplight(openApiSpec: Document) {
  // Clean before preprocessing clones the response document. Validation
  // consumes these processed documents and need not walk them again.
  traverse(openApiSpec, { allKeys: true }, (schema) => {
    if ('x-stoplight' in schema) delete schema['x-stoplight'];
  });
}

export function createRequestAjv(
  openApiSpec: Document,
  options: Options = {},
): AjvInstance {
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
  const ajv = createAjv(openApiSpec, options, direction);
  // Component pointers are fragments of the transformed document. Registering
  // each as a separate root makes nested references relative to the component.
  if (ajv.opts.schemaId === 'id') {
    // OpenAPI 3.0 has no schema identifiers. A dictionary entry named id
    // is not a URI, and examples and extensions can contain arbitrary $id data.
    ajv.opts.schemaId = '$id';
    const root = {};
    exposeDocument(root, openApiSpec);
    ajv.addSchema(root, '');
  } else {
    indexDocument(ajv, openApiSpec);
  }

  return ajv;
}

function indexDocument(ajv: AjvInstance, doc: Document) {
  // Index Schema Objects, not arbitrary examples and vendor data. Use a
  // schema map so names like "default" are never treated as keywords.
  const { schemas, ...components } = doc.components ?? {};
  const resources = new Set<object>(Object.values(schemas ?? {}));
  const seen = new Set<object>();
  // Dictionary keys are user names, even when they resemble OpenAPI fields.
  function collect(container: object, dictionary = false) {
    if (seen.has(container)) return;
    seen.add(container);
    for (const [key, value] of Object.entries(container)) {
      if (!value || typeof value !== 'object') continue;
      if (dictionary) {
        collect(value);
      } else if (key === 'schema') {
        resources.add(value);
      } else if (
        key !== 'example' && key !== 'examples' && !key.startsWith('x-')
      ) {
        const map =
          container === components ||
          key === 'headers' ||
          key === 'content' ||
          key === 'encoding' ||
          key === 'responses';
        collect(value, map);
      }
    }
  }
  collect(components);
  if (doc.paths) collect(doc.paths, true);
  const $defs: Record<number, object> = {};
  let index = 0;
  for (const resource of resources) $defs[index++] = resource;
  const root = { $defs };
  exposeDocument(root, doc);
  ajv.addSchema(root, '');

  // Promote document-local anchors to pointer aliases once, so that each
  // anonymous operation wrapper can resolve them without walking the document.
  const local = ajv.schemas[''].localRefs;
  if (local) {
    Object.defineProperty(root, 'anchors', { value: local });
    for (const ref of Object.keys(local)) {
      ajv.refs[ref] = '#/anchors/' + encodeURIComponent(ref);
    }
  }
}

function createAjv(
  openApiSpec: Document,
  options: Options = {},
  direction: 'request' | 'response' | 'constraints' = 'request',
): AjvInstance {
  const { ajvFormats, ...ajvOptions } = options;

  const ajv = factoryAjv(openApiSpec.openapi, {
    ...ajvOptions,
    // Anonymous operation wrappers must never replace the local reference root.
    addUsedSchema: false,
    formats
  });

  if (ajv.opts.discriminator) {
    ajv.removeKeyword('discriminator');
    ajv.addKeyword(createOpenApiDiscriminatorKeyword(openApiSpec));
  }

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

  if (direction !== 'response') {
    // Ajv keeps post-validation rules even after removeKeyword. Never
    // register the modifying hook for a wire-only constraint check.
    if (direction === 'constraints' && options.serDesMap) {
      ajv.addKeyword('x-eov-req-serdes');
    } else if (options.serDesMap) {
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
              const pending: PendingConversions = ctx.rootData?.[pendingConversions];
              if (pending) pending.convert(ctx, data, sch);
              else ctx.parentData[ctx.parentDataProperty] = sch.deserialize(data);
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
      discardFailedConversions(ajv);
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
      // For 3.1 string type arrays, compile the wire check inline. Strings
      // and nulls need neither a callback nor a write to the parent.
      ajv.addKeyword({
        keyword: 'x-eov-res-string',
        before: 'x-eov-type',
        modifying: true,
        error: { message: 'format is invalid' },
        code(cxt) {
          const { gen, data, parentSchema, it } = cxt;
          const codec = gen.scopeValue('obj', {
            ref: options.serDesMap[parentSchema.format],
          });
          // Preserve native coercion for primitives and singleton arrays.
          const input = it.opts.coerceTypes
            ? _`typeof ${data} === "object" && ${data} !== null`
            : _`typeof ${data} !== "string" && ${data} !== null`;
          const serialize = it.opts.coerceTypes === 'array'
            ? _`${input} && !(Array.isArray(${data}) && ${data}.length === 1)`
            : input;
          // The root { response: body } wrapper is discarded by Express
          // middleware. Only replace values inside the actual response.
          // Compare parents at runtime because a $ref can serve both roles.
          gen.if(_`${serialize} && ${it.parentData} !== ${N.rootData}`, () => {
            // A frozen property or setter may silently discard the write.
            // Validate the stored value, never a temporary replacement.
            const stored = _`${it.parentData}[${it.parentDataProperty}]`;
            const value = gen.let('serialized');
            gen.try(
              () => {
                gen.assign(value, _`${codec}.serialize(${data})`);
                gen.if(_`typeof ${value} === "string"`, () => {
                  gen.assign(stored, value);
                  gen.assign(data, stored);
                });
              },
              () => gen.assign(value, _`undefined`),
            );
            gen.if(_`typeof ${value} !== "string" || ${data} !== ${value}`, () =>
              cxt.error(),
            );
          });
          const valid = gen.name('valid');
          cxt.subschema({ keyword: cxt.keyword }, valid);
          cxt.ok(valid);
        },
      });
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

function createOpenApiDiscriminatorKeyword(
  openApiSpec: Document,
): CodeKeywordDefinition {
  return {
    keyword: 'discriminator',
    type: 'object',
    schemaType: 'object',
    error: {
      message: ({ params: { discrError, tagName } }) =>
        discrError === DiscrError.Tag
          ? `tag "${tagName}" must be string`
          : `value of tag "${tagName}" must be in oneOf`,
      params: ({ params: { discrError, tag, tagName } }) =>
        _`{error: ${discrError}, tag: ${tagName}, tagValue: ${tag}}`,
    },
    code(cxt: KeywordCxt) {
      const { gen, data, schema, parentSchema, it } = cxt;
      if (!it.opts.discriminator) {
        throw new Error('discriminator: requires discriminator option');
      }
      const tagName = schema?.propertyName;
      if (typeof tagName !== 'string' || !tagName) {
        throw new Error('discriminator: requires propertyName');
      }
      const unionKeyword: 'oneOf' | 'anyOf' | null = Array.isArray(
        parentSchema.oneOf,
      )
        ? 'oneOf'
        : Array.isArray(parentSchema.anyOf)
          ? 'anyOf'
          : null;
      // Base schemas referenced via allOf may declare discriminator without oneOf/anyOf.
      if (!unionKeyword) return;
      const variants: AnySchemaObject[] = parentSchema[unionKeyword];

      const mapping = getMapping();
      if (!Object.keys(mapping).length) return;

      const valid = gen.let('valid', false);
      const tag = gen.const('tag', _`${data}${getProperty(tagName)}`);
      gen.if(
        _`typeof ${tag} == "string"`,
        () => validateMapping(),
        () => cxt.error(false, { discrError: DiscrError.Tag, tag, tagName }),
      );
      cxt.ok(valid);

      function validateMapping(): void {
        gen.if(false);
        for (const tagValue of Object.keys(mapping)) {
          gen.elseIf(_`${tag} === ${tagValue}`);
          gen.assign(valid, applyTagSchema(mapping[tagValue]));
        }
        gen.else();
        cxt.error(false, { discrError: DiscrError.Mapping, tag, tagName });
        gen.endIf();
      }

      function applyTagSchema(schemaProp: number): Name {
        const _valid = gen.name('valid');
        const schCxt = cxt.subschema(
          { keyword: unionKeyword, schemaProp },
          _valid,
        );
        cxt.mergeEvaluated(schCxt, Name);
        return _valid;
      }

      function resolveNode(node: any): any {
        if (!node || typeof node !== 'object' || typeof node.$ref !== 'string')
          return node;
        const ref = node.$ref;
        const hasSiblings = schemaHasRulesButRef(node, it.self.RULES);
        const local = localTarget<any>(openApiSpec, ref);
        if (local && !hasSiblings) return local;
        if (!hasSiblings) {
          const resolved = resolveRef.call(
            it.self,
            it.schemaEnv.root,
            it.baseId,
            ref,
          );
          const target =
            resolved instanceof SchemaEnv ? resolved.schema : resolved;
          if (target === undefined) {
            throw new MissingRefError(it.opts.uriResolver, it.baseId, ref);
          }
          return target;
        }
        return local ?? node;
      }

      function extractPropertyTags(
        node: any,
        visited = new Set<object>(),
      ): string[] {
        const resolved = resolveNode(node);
        if (!resolved || typeof resolved !== 'object' || visited.has(resolved))
          return [];
        visited.add(resolved);
        const found: string[] = [];
        const propSch = resolved.properties?.[tagName];
        if (propSch && typeof propSch === 'object') {
          const resolvedProp = resolveNode(propSch);
          if (typeof resolvedProp?.const === 'string') {
            found.push(resolvedProp.const);
          } else if (Array.isArray(resolvedProp?.enum)) {
            for (const v of resolvedProp.enum) {
              if (typeof v === 'string') found.push(v);
            }
          }
        }
        if (Array.isArray(resolved.allOf)) {
          for (const sub of resolved.allOf) {
            for (const v of extractPropertyTags(sub, visited)) {
              if (!found.includes(v)) found.push(v);
            }
          }
        }
        return found;
      }

      function collectBranchTags(
        branch: any,
        discMapping: Record<string, string> | undefined,
        visited = new Set<object>(),
      ): string[] {
        if (!branch || typeof branch !== 'object') return [];
        const ref: string | undefined =
          typeof branch.$ref === 'string' ? branch.$ref : undefined;
        const refName = ref
          ? (ref.split('/components/schemas/')[1] ?? ref.split('/').pop())
          : undefined;

        if (discMapping && typeof discMapping === 'object' && ref) {
          const explicit = Object.keys(discMapping).filter(
            (k) =>
              discMapping[k] === ref || (refName && discMapping[k] === refName),
          );
          if (explicit.length > 0) return explicit;
        }

        const resolved = resolveNode(branch);
        if (resolved && typeof resolved === 'object' && !visited.has(resolved)) {
          const nextVisited = new Set(visited);
          nextVisited.add(resolved);

          const subVariants = Array.isArray(resolved.oneOf)
            ? resolved.oneOf
            : Array.isArray(resolved.anyOf)
              ? resolved.anyOf
              : null;
          if (
            subVariants &&
            resolved.discriminator?.propertyName === tagName
          ) {
            const subTags: string[] = [];
            for (const subBranch of subVariants) {
              for (const t of collectBranchTags(
                subBranch,
                resolved.discriminator.mapping,
                nextVisited,
              )) {
                if (!subTags.includes(t)) subTags.push(t);
              }
            }
            if (subTags.length > 0) return subTags;
          }

          const propTags = extractPropertyTags(resolved);
          if (propTags.length > 0) return propTags;
        }

        return refName ? [refName] : [];
      }

      function getMapping(): Record<string, number> {
        const oneOfMapping: Record<string, number> = Object.create(null);
        for (let i = 0; i < variants.length; i++) {
          const tags = collectBranchTags(variants[i], schema.mapping);
          if (!tags.length) {
            throw new Error(
              `discriminator: oneOf subschemas (or referenced schemas) must have "properties/${tagName}"`,
            );
          }
          for (const tagValue of tags) {
            if (tagValue in oneOfMapping && oneOfMapping[tagValue] !== i) {
              throw new Error(
                `discriminator: "${tagName}" values must be unique strings`,
              );
            }
            oneOfMapping[tagValue] = i;
          }
        }
        return oneOfMapping;
      }
    },
  };
}
