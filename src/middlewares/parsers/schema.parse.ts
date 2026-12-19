import { OpenAPIV3, ParametersSchema, BadRequest } from '../../framework/types';
import {
  allOfDefault,
  dereferenceParameter,
  normalizeParameter,
  resolveLocalRef,
} from './util';
import Ajv from 'ajv';

const PARAM_TYPE = {
  query: 'query',
  header: 'headers',
  path: 'params',
  cookie: 'cookies',
};

type Parameter = OpenAPIV3.ReferenceObject | OpenAPIV3.ParameterObject;

/**
 * A class top arse incoing parameters and populate a list of request fields e.g. id and field types e.g. query
 * whose value must later be parsed as a JSON object, JSON Exploded Object, JSON Array, or JSON Exploded Array
 */
export class ParametersSchemaParser {
  private _ajv: Ajv;
  private _apiDocs: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1;

  constructor(ajv: Ajv, apiDocs: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1) {
    this._ajv = ajv;
    this._apiDocs = apiDocs;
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
      // drops a `default` written next to the `$ref` (OpenAPI 3.1). Nothing
      // is inferred over it.
      const ownDefault = (parameter.schema as { default?: unknown } | undefined)
        ?.default;
      if (
        parameter.style !== 'deepObject' &&
        schema.default === undefined &&
        ownDefault === undefined
      ) {
        const inferred = allOfDefault(schema, (ref) =>
          resolveLocalRef(this._apiDocs, ref),
        );
        if (inferred !== undefined) {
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
