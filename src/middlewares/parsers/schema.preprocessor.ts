import Ajv from 'ajv';
import { projectRequired } from './schema.composition';
import { atPath, pointerPath, visitSchemaChildren } from './schema.traverser';
import * as cloneDeep from 'lodash.clonedeep';
import { createRequestAjv } from '../../framework/ajv';
import {
  OpenAPIV3,
  SerDesMap,
  Options,
  ValidateResponseOpts,
} from '../../framework/types';

interface TopLevelPathNodes {
  requestBodies: Root<SchemaObject>[];
  requestParameters: Root<SchemaObject>[];
  responses: Root<SchemaObject>[];
}
interface TopLevelSchemaNodes extends TopLevelPathNodes {
  schemas: Root<SchemaObject>[];
}

class Root<T> {
  constructor(
    public readonly schema: T,
    public readonly path: string[],
  ) {}
}

function isParameterObject(
  node: ParameterObject | ReferenceObject,
): node is ParameterObject {
  return !(node as ReferenceObject).$ref;
}
function isReferenceObject(
  node: ArraySchemaObject | NonArraySchemaObject | ReferenceObject,
): node is ReferenceObject {
  return !!(node as ReferenceObject).$ref;
}
function isArraySchemaObject(
  node: ArraySchemaObject | NonArraySchemaObject | ReferenceObject,
): node is ArraySchemaObject {
  return !!(node as ArraySchemaObject).items;
}
function isNonArraySchemaObject(
  node: ArraySchemaObject | NonArraySchemaObject | ReferenceObject,
): node is NonArraySchemaObject {
  return !isArraySchemaObject(node) && !isReferenceObject(node);
}

type ArraySchemaObject = OpenAPIV3.ArraySchemaObject;
type NonArraySchemaObject = OpenAPIV3.NonArraySchemaObject;
type OperationObject = OpenAPIV3.OperationObject;
type ParameterObject = OpenAPIV3.ParameterObject;
type ReferenceObject = OpenAPIV3.ReferenceObject;
type SchemaObject = OpenAPIV3.SchemaObject;
type Schema = ReferenceObject | SchemaObject;

if (!Array.prototype['flatMap']) {
  // polyfill flatMap
  // TODO remove me when dropping node 10 support
  Array.prototype['flatMap'] = function (lambda) {
    return Array.prototype.concat.apply([], this.map(lambda));
  };
  Object.defineProperty(Array.prototype, 'flatMap', { enumerable: false });
}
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
export class SchemaPreprocessor {
  private ajv: Ajv;
  private apiDoc: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1;
  private apiDocRes: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1;
  private readonly is31: boolean;
  private serDesMap: SerDesMap;
  private responseOpts: ValidateResponseOpts;
  private resolvedSchemaCache = new Map<string, SchemaObject>();

  constructor(
    apiDoc: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1,
    ajvOptions: Options,
    validateResponsesOpts: ValidateResponseOpts,
  ) {
    this.ajv = createRequestAjv(apiDoc, ajvOptions);
    this.apiDoc = apiDoc;
    this.is31 = apiDoc.openapi.startsWith('3.1.');
    this.serDesMap = ajvOptions.serDesMap;
    this.responseOpts = validateResponsesOpts;
  }

  public preProcess() {
    const componentSchemas = this.gatherComponentSchemaNodes();
    const paths = this.gatherSchemaNodesFromPaths();

    // Now that we've processed paths, clone a response spec if we are validating responses
    this.apiDocRes = !!this.responseOpts ? cloneDeep(this.apiDoc) : null;

    if (this.apiDoc.components) {
      this.removeExamples(this.apiDoc.components);
    }

    this.traverseSchemas({ schemas: componentSchemas, ...paths });

    return {
      apiDoc: this.apiDoc,
      apiDocRes: this.apiDocRes,
    };
  }

  private gatherComponentSchemaNodes(): Root<SchemaObject>[] {
    const nodes = [];
    const componentSchemaMap = this.apiDoc?.components?.schemas ?? [];
    for (const [id, s] of Object.entries(componentSchemaMap)) {
      const schema = this.resolveSchemaObject(s);
      this.apiDoc.components.schemas[id] = schema;
      const path = ['components', 'schemas', id];
      const node = new Root(schema, path);
      nodes.push(node);
    }
    return nodes;
  }

  private gatherSchemaNodesFromPaths(): TopLevelPathNodes {
    const requestBodySchemas = [];
    const requestParameterSchemas = [];
    const responseSchemas = [];

    for (const [p, pi] of Object.entries(this.apiDoc.paths ?? {})) {
      const pathItem = this.resolveSchema<OpenAPIV3.PathItemObject>(pi);

      // Since OpenAPI 3.1, paths can be a #ref to reusable path items
      // The following line mutates the paths item to dereference the reference, so that we can process as a POJO, as we would if it wasn't a reference
      this.apiDoc.paths[p] = pathItem;

      for (const method of Object.keys(pathItem)) {
        if (httpMethods.has(method)) {
          const operation = <OpenAPIV3.OperationObject>pathItem[method];
          // Adds path declared parameters to the schema's parameters list
          this.preprocessPathLevelParameters(method, pathItem);
          const path = ['paths', p, method];
          const node = new Root<OpenAPIV3.OperationObject>(operation, path);
          const requestBodies = this.extractRequestBodySchemaNodes(node);
          const responseBodies = this.extractResponseSchemaNodes(node);
          const requestParameters =
            this.extractRequestParameterSchemaNodes(node);

          requestBodySchemas.push(...requestBodies);
          responseSchemas.push(...responseBodies);
          requestParameterSchemas.push(...requestParameters);
        }
      }
    }

    return {
      requestBodies: requestBodySchemas,
      requestParameters: requestParameterSchemas,
      responses: responseSchemas,
    };
  }

  private traverseSchemas(nodes: TopLevelSchemaNodes) {
    const seen = new Set<object>();
    const visit = (schema: Schema, path: string[], resource?: string[]) => {
      if (!schema || typeof schema !== 'object' || seen.has(schema)) return;
      seen.add(schema);
      if (this.is31 && schema['$id']) resource = path;

      if ('$ref' in schema && schema.$ref) {
        const pointer = pointerPath(schema.$ref);
        if (pointer) {
          const target = resource ? resource.concat(pointer) : pointer;
          visit(atPath(this.apiDoc, target) as Schema, target, resource);
        }
        if (!this.is31) return;
      }

      visitSchemaChildren(schema, this.is31, (child, keyword, key) => {
        const childPath = [...path, keyword];
        if (key !== undefined) childPath.push(key);
        visit(child, childPath, resource);
      });

      // Project after visiting children so changed inline allOf paths can
      // safely reuse their already-preprocessed descendants.
      this.prepareSchema(
        schema as OpenAPIV3.CompositionSchemaObject,
        this.apiDoc,
        resource,
        'readOnly',
      );
      if (this.apiDocRes) {
        const response = atPath(this.apiDocRes, path);
        if (response)
          this.prepareSchema(response, this.apiDocRes, resource, 'writeOnly');
      }
    };

    for (const roots of [
      nodes.schemas,
      nodes.requestBodies,
      nodes.responses,
      nodes.requestParameters,
    ]) {
      for (const { schema, path } of roots) visit(schema, path);
    }

    // Only request body roots use the legacy discriminator shortcut.
    // Compile once the referenced components have their request projections.
    for (const { schema } of nodes.requestBodies) {
      if (schema)
        this.processDiscriminator(schema as OpenAPIV3.CompositionSchemaObject);
    }
  }

  private prepareSchema(
    schema: OpenAPIV3.CompositionSchemaObject,
    doc: object,
    resource: string[] | undefined,
    flag: 'readOnly' | 'writeOnly',
  ) {
    this.handleSerDes(schema);
    this.removeExamples(schema);
    if (schema.allOf || schema.required) {
      projectRequired(
        schema,
        resource ? atPath(doc, resource) : doc,
        this.is31,
        flag,
      );
    }
  }

  private processDiscriminator(schema: OpenAPIV3.CompositionSchemaObject) {
    if (!schema.discriminator?.propertyName) return;
    const { oneOf, anyOf, discriminator, ...parent } = schema;
    // Selecting just one branch would bypass the other composition keywords.
    if (
      schema.allOf ||
      (oneOf && anyOf) ||
      schema['_discriminator'] ||
      '$ref' in schema
    )
      return;
    const alternatives = oneOf ?? anyOf;
    if (!alternatives) return;

    const options: { option: string; ref: string }[] = [];
    const validators = Object.create(null);
    for (const branch of alternatives) {
      if (!branch || typeof branch !== 'object' || !('$ref' in branch))
        continue;
      const ref = this.getKeyFromRef(branch.$ref);
      const mapping = discriminator.mapping ?? {};
      const keys = Object.keys(mapping).filter(
        (key) => mapping[key] === branch.$ref,
      );
      if (!keys.length && ref) keys.push(ref);
      if (!keys.length) continue;
      const validate = this.ajv.compile({ ...parent, allOf: [branch] });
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

  /**
   * Attach custom `x-eov-*-serdes` vendor extension for performing
   * serialization (response) and deserialization (request) of data.
   *
   * This only applies to `type=string` schemas with a `format` that was flagged for serdes.
   *
   * The goal of this function is to define a JSON schema that:
   * 1) Only performs the method for matching req/res (e.g. never deserialize a response)
   * 2) Validates initial data THEN performs serdes THEN validates output. In that order.
   * 3) Hide internal schema keywords (and its validation errors) from user.
   *
   * The solution is in three parts:
   * 1) Remove the `type` keywords and replace it with a custom clone `x-eov-type`.
   *    This ensures that we control the order of type validations,
   *    and allows the response serialization to occur before AJV enforces the type.
   * 2) Add an `x-eov-req-serdes` keyword.
   *    This keyword will deserialize the request string AFTER all other validations occur,
   *    ensuring that the string is valid before modifications.
   *    This keyword is only attached when deserialization is enabled.
   * 3) Add an `x-eov-res-serdes` keyword.
   *    This keyword will serialize the response object BEFORE any other validations occur,
   *    ensuring the output is validated as a string.
   *    This keyword is only attached when serialization is enabled.
   * 4) If `nullable` is set, set the type as every possible type.
   *    Then initial type checking will _always_ pass and the `x-eov-type` will narrow it down later.
   *
   * See [`createAjv`](../../framework/ajv/index.ts) for custom keyword definitions.
   *
   */
  private handleSerDes(schema: SchemaObject) {
    if (
      schema.type === 'string' &&
      !!schema.format &&
      this.serDesMap[schema.format]
    ) {
      const serDes = this.serDesMap[schema.format];
      (<any>schema)['x-eov-type'] = schema.type;
      if ('nullable' in schema) {
        // Ajv requires `type` keyword with `nullable` (regardless of value).
        (<any>schema).type = ['string', 'number', 'boolean', 'object', 'array'];
      } else {
        delete schema.type;
      }
      if (serDes.deserialize) {
        schema['x-eov-req-serdes'] = serDes;
      }
      if (serDes.serialize) {
        schema['x-eov-res-serdes'] = serDes;
      }
    }
  }

  private removeExamples(
    object: OpenAPIV3.SchemaObject | OpenAPIV3.MediaTypeObject,
  ): void {
    delete object?.example;
    delete object?.examples;
  }

  /**
   * extract all requestBodies' schemas from an operation
   * @param op
   */
  private extractRequestBodySchemaNodes(
    node: Root<OpenAPIV3.OperationObject>,
  ): Root<SchemaObject>[] {
    const op = node.schema;
    const bodySchema = this.resolveSchema<OpenAPIV3.RequestBodyObject>(
      op.requestBody,
    );
    op.requestBody = bodySchema;

    if (!bodySchema?.content) return [];

    const result: Root<SchemaObject>[] = [];
    const contentEntries = Object.entries(bodySchema.content);
    for (const [type, mediaTypeObject] of contentEntries) {
      const mediaTypeSchema = this.resolveSchemaObject(mediaTypeObject.schema);
      op.requestBody.content[type].schema = mediaTypeSchema;

      // TODO replace with visitor
      this.removeExamples(op.requestBody.content[type]);

      const path = [...node.path, 'requestBody', 'content', type, 'schema'];
      result.push(new Root(mediaTypeSchema, path));
    }
    return result;
  }

  private extractResponseSchemaNodes(
    node: Root<OpenAPIV3.OperationObject>,
  ): Root<SchemaObject>[] {
    const op = node.schema;
    const responses = op.responses;

    if (!responses) return [];

    const schemas: Root<SchemaObject>[] = [];
    for (const [statusCode, response] of Object.entries(responses)) {
      const rschema = this.resolveSchema<OpenAPIV3.ResponseObject>(response);
      if (!rschema) {
        // issue #553
        // TODO the schema failed to resolve.
        // This can occur with multi-file specs
        // improve resolution, so that rschema resolves (use json ref parser?)
        continue;
      }
      responses[statusCode] = rschema;

      if (rschema.content) {
        for (const [type, mediaType] of Object.entries(rschema.content)) {
          const schema = this.resolveSchemaObject(mediaType?.schema);
          if (schema) {
            rschema.content[type].schema = schema;
            const path = [
              ...node.path,
              'responses',
              statusCode,
              'content',
              type,
              'schema',
            ];

            // TODO replace with visitor
            this.removeExamples(rschema.content[type]);

            schemas.push(new Root(schema, path));
          }
        }
      }
    }
    return schemas;
  }

  private extractRequestParameterSchemaNodes(
    operationNode: Root<OperationObject>,
  ): Root<SchemaObject>[] {
    return (operationNode.schema.parameters ?? []).flatMap((node, index) => {
      const parameterObject = isParameterObject(node) ? node : undefined;

      // TODO replace with visitor
      // TODO This does not handle JSON query parameters
      this.removeExamples(parameterObject);

      if (!parameterObject?.schema) return [];

      const schema = isNonArraySchemaObject(parameterObject.schema)
        ? parameterObject.schema
        : undefined;
      if (!schema) return [];

      return new Root(schema, [
        ...operationNode.path,
        'parameters',
        String(index),
        'schema',
      ]);
    });
  }

  // In 3.1 a Schema Object can constrain its reference. Keep the wrapper
  // intact so Ajv evaluates both, without modifying the target component.
  private resolveSchemaObject(schema): SchemaObject {
    if (this.is31 && schema?.$ref && Object.keys(schema).length > 1) {
      return schema;
    }
    return this.resolveSchema<SchemaObject>(schema);
  }

  private resolveSchema<T>(schema): T {
    if (!schema) return null;
    const ref = schema?.['$ref'];
    if (ref && this.resolvedSchemaCache.has(ref)) {
      return this.resolvedSchemaCache.get(ref) as T;
    }
    let res = (ref ? this.ajv.getSchema(ref)?.schema : schema) as T;
    if (ref && !res) {
      res = atPath(this.apiDoc, pointerPath(ref)) as T;
    }
    if (ref) {
      this.resolvedSchemaCache.set(ref, res);
    }
    return res;
  }
  /**
   * add path level parameters to the schema's parameters list
   * @param pathItemKey
   * @param pathItem
   */
  private preprocessPathLevelParameters(
    pathItemKey: string,
    pathItem: OpenAPIV3.PathItemObject,
  ) {
    const parameters = pathItem.parameters ?? [];

    if (parameters.length === 0) return;

    const v = this.resolveSchema<OpenAPIV3.OperationObject>(
      pathItem[pathItemKey],
    );
    if (v === parameters) return;
    v.parameters = v.parameters || [];

    const match = (
      pathParam: OpenAPIV3.ReferenceObject | OpenAPIV3.ParameterObject,
      opParam: OpenAPIV3.ReferenceObject | OpenAPIV3.OperationObject,
    ) =>
      // if name or ref exists and are equal
      (opParam['name'] && opParam['name'] === pathParam['name']) ||
      (opParam['$ref'] && opParam['$ref'] === pathParam['$ref']);

    // Add Path level query param to list ONLY if there is not already an operation-level query param by the same name.
    for (const param of parameters) {
      if (!v.parameters.some((vparam) => match(param, vparam))) {
        v.parameters.push(param);
      }
    }
  }

  getKeyFromRef(ref) {
    return ref.split('/components/schemas/')[1];
  }
}
