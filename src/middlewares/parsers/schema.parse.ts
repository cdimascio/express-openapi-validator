import { OpenAPIV3, ParametersSchema, BadRequest } from '../../framework/types';
import {
  allOfDefault,
  dereferenceParameter,
  normalizeParameter,
  resolveLocalRef,
} from './util';
import Ajv from 'ajv';
import { isDeepStrictEqual } from 'util';
import { assertVersion } from '../../framework/openapi/assert.version';

const PARAM_TYPE = {
  query: 'query',
  header: 'headers',
  path: 'params',
  cookie: 'cookies',
};

type Parameter = OpenAPIV3.ReferenceObject | OpenAPIV3.ParameterObject;

/**
 * Locations where an inferred default reaches the request. Cookies are
 * validated on a copy of `req.cookies`, so a default there would satisfy
 * `required` without ever reaching the handler. Path parameters are always
 * present.
 */
const INFER_DEFAULT_IN = new Set(['query', 'header']);

/**
 * A class top arse incoing parameters and populate a list of request fields e.g. id and field types e.g. query
 * whose value must later be parsed as a JSON object, JSON Exploded Object, JSON Array, or JSON Exploded Array
 */
export class ParametersSchemaParser {
  private _ajv: Ajv;
  private _apiDocs: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1;
  private _isOpenApi31: boolean;

  constructor(ajv: Ajv, apiDocs: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1) {
    this._ajv = ajv;
    this._apiDocs = apiDocs;
    this._isOpenApi31 = assertVersion(apiDocs.openapi).minor === '1';
  }

  /**
   * Parse incoing parameters and populate a list of request fields e.g. id and field types e.g. query
   * whose value must later be parsed as a JSON object, JSON Exploded Object, JSON Array, or JSON Exploded Array
   * @param path
   * @param parameters
   */
  public parse(path: string, parameters: Parameter[] = []): ParametersSchema {
    const schemas = { query: {}, headers: {}, params: {}, cookies: {} };

    parameters.forEach((p) => {
      const parameter = dereferenceParameter(this._apiDocs, p);

      this.validateParameterType(path, parameter);

      const reqField = PARAM_TYPE[parameter.in];
      const { name, schema } = normalizeParameter(this._ajv, parameter);

      if (!schemas[reqField].properties) {
        schemas[reqField] = {
          type: 'object',
          properties: {},
        };
      }

      let propertySchema = schema;
      // `normalizeParameter` replaces a `$ref` schema with its target, which
      // drops keywords written next to the `$ref`. OpenAPI 3.0 ignores them.
      // In OpenAPI 3.1 they can only block a default: the default inferred
      // from the target must also be the one default of the original schema,
      // including a sibling `default` and the sibling `allOf`.
      const original = parameter.schema as { $ref?: string } | undefined;
      const siblings = this._isOpenApi31 && original?.$ref !== undefined;
      if (
        INFER_DEFAULT_IN.has(parameter.in) &&
        parameter.style !== 'deepObject' &&
        schema.default === undefined
      ) {
        const resolve = (ref: string) => resolveLocalRef(this._apiDocs, ref);
        const inferred = allOfDefault(schema, resolve);
        if (
          inferred !== undefined &&
          (!siblings ||
            isDeepStrictEqual(allOfDefault(original, resolve), inferred))
        ) {
          propertySchema = { ...schema, default: inferred };
        }
      }
      schemas[reqField].properties[name] = propertySchema;
      if (reqField === 'query' && parameter.allowEmptyValue) {
        if (!schemas[reqField].allowEmptyValue) {
          schemas[reqField].allowEmptyValue = new Set<string>();
        }
        schemas[reqField].allowEmptyValue.add(name);
      }
      if (parameter.required) {
        if (!schemas[reqField].required) {
          schemas[reqField].required = [];
        }
        schemas[reqField].required.push(name);
      }
    });

    return schemas;
  }

  private validateParameterType(
    path: string,
    parameter: OpenAPIV3.ParameterObject,
  ): void {
    const isKnownType = PARAM_TYPE[parameter.in];
    if (!isKnownType) {
      const message = `Parameter 'in' has incorrect value '${parameter.in}' for [${parameter.name}]`;
      throw new BadRequest({ path: path, message: message });
    }

    const hasSchema = () => {
      const contentType =
        parameter.content && Object.keys(parameter.content)[0];
      return !parameter.schema || !parameter.content?.[contentType]?.schema;
    };

    if (!hasSchema()) {
      const message = `No available parameter in 'schema' or 'content' for [${parameter.name}]`;
      throw new BadRequest({ path: path, message: message });
    }
  }
}
