import { Request } from 'express';
import Ajv from 'ajv';
import {
  BadRequest,
  OpenApiRequest,
  OpenApiRequestMetadata,
  OpenAPIV3,
  ValidationSchema,
} from '../../framework/types';
import * as url from 'url';
import { unescape as decodeQueryComponent } from 'querystring';
import { dereferenceParameter, normalizeParameter } from './util';
import { scopedLocalSchema } from './schema.traverser';
import * as mediaTypeParser from 'media-typer';
import * as contentTypeParser from 'content-type';
import { parse } from 'qs';

type SchemaObject = OpenAPIV3.SchemaObject;
type ReferenceObject = OpenAPIV3.ReferenceObject;
type ParameterObject = OpenAPIV3.ParameterObject;

const RESERVED_CHARS = /[\:\/\?#\[\]@!\$&\'()\*\+,;=]/;

const ARRAY_DELIMITER = {
  simple: ',',
  form: ',',
  spaceDelimited: ' ',
  pipeDelimited: '|',
};

const REQUEST_FIELDS = {
  query: 'query',
  header: 'headers',
  path: 'params',
  cookie: 'cookies',
};

type Schema = ReferenceObject | SchemaObject;

/**
 * A class top parse and mutate the incoming request parameters according to the openapi spec.
 * the request is mutated to accomodate various styles and types e.g. form, explode, deepObject, etc
 */
export class RequestParameterMutator {
  private _apiDocs: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1;
  private path: string;
  private ajv: Ajv;
  private parsedSchema: ValidationSchema;

  constructor(
    ajv: Ajv,
    apiDocs: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1,
    path: string,
    parsedSchema: ValidationSchema,
    private readonly arrayProperties?: ReadonlyMap<string, ReadonlyMap<string, boolean>>,
  ) {
    this.ajv = ajv;
    this._apiDocs = apiDocs;
    this.path = path;
    this.parsedSchema = parsedSchema;
  }

  // Build once per cached middleware. Each property maps to its nullable flag.
  static deepObjectArrays(
    apiDoc: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1,
    parameters: (ParameterObject | ReferenceObject)[] = [],
  ) {
    const is31 = apiDoc.openapi.startsWith('3.1.');
    const arrays = new Map<string, Map<string, boolean>>();
    for (const entry of parameters) {
      const param = dereferenceParameter(apiDoc, entry);
      if (param.in !== 'query' || param.style !== 'deepObject') continue;

      // Use the original parameter schema, rather than a merged decoding
      // schema which may have lost the resource of a referenced property.
      const root = scopedLocalSchema(apiDoc, param.schema, is31);
      if (!root) continue;
      const parts = [root];
      for (const member of root.schema.allOf ?? []) {
        parts.push(scopedLocalSchema(root.resource, member, is31));
      }
      // An unresolved member may constrain the same fields. Do not guess.
      if (parts.some((part) => !part)) continue;

      const fields = new Map<string, boolean>();
      const seen = parts.length > 1 ? new Set<string>() : undefined;
      for (const part of parts) {
        for (const [key, property] of Object.entries(
          part.schema.properties ?? {},
        )) {
          // Leave multiple definitions of the same field to the validator.
          if (seen?.has(key)) {
            fields.delete(key);
            continue;
          }
          seen?.add(key);
          const field = scopedLocalSchema(part.resource, property, is31)
            ?.schema;
          if (field?.type === 'array') {
            fields.set(key, field.nullable === true);
          } else if (is31 && Array.isArray(field?.type)) {
            const types = field.type;
            if (types.length === 1 && types[0] === 'array') {
              fields.set(key, false);
            } else if (
              types.length === 2 &&
              types.includes('array') &&
              types.includes('null')
            ) {
              fields.set(key, true);
            }
          }
        }
      }
      if (fields.size) arrays.set(param.name, fields);
    }
    return arrays.size ? arrays : undefined;
  }

  /**
   * Modifies an incoming request object by applying the openapi schema
   * req values may be parsed/mutated as a JSON object, JSON Exploded Object, JSON Array, or JSON Exploded Array
   * @param req
   */
  public modifyRequest(req: OpenApiRequest): void {
    const { parameters } = (<OpenApiRequestMetadata>req.openapi).schema;
    const rawQueryString = url.parse(req.originalUrl).query;
    const rawQuery = this.parseQueryStringUndecoded(rawQueryString);
    // undefined until the first CSV query array, null if no commas are encoded.
    let rawArrayValues: Map<string, string> | null | undefined;

    req.query = this.handleBracketNotationQueryFields(req.query);

    (parameters || []).forEach((p) => {
      const parameter = dereferenceParameter(this._apiDocs, p);
      const { name, schema: target } = normalizeParameter(this.ajv, parameter);
      const schema = target?.['$ref']
        ? this.parsedSchema[REQUEST_FIELDS[parameter.in]]?.properties?.[name] ?? target
        : target;

      const { type } = <SchemaObject>schema;
      const { style, explode } = parameter;
      const i = req.originalUrl.indexOf('?');
      const queryString = req.originalUrl.substr(i + 1);

      if (
        parameter.in === 'query' &&
        !parameter.allowReserved &&
        !!parameter.explode
      ) {
        //} && !!parameter.explode) {
        this.validateReservedCharacters(name, rawQuery);
      }
      if (
        parameter.in === 'query' &&
        !parameter.allowReserved &&
        !parameter.explode
      ) {
        //} && !!parameter.explode) {
        // a comma is no delimiter for spaceDelimited and pipeDelimited
        const delimiter = ARRAY_DELIMITER[style];
        this.validateReservedCharacters(
          name,
          rawQuery,
          delimiter === undefined || delimiter === ',',
        );
      }

      if (parameter.content) {
        this.handleContent(req, name, parameter);
      } else if (parameter.in === 'query' && this.isObjectOrXOf(schema)) {
        // handle bracket notation and mutates query param

        if (style === 'form' && explode) {
          this.parseJsonAndMutateRequest(req, parameter.in, name);
          // The parser also includes properties contributed by 3.1 $ref siblings.
          const resolved = this.parsedSchema.query?.['properties']?.[name] ?? schema;
          this.handleFormExplode(req, name, resolved, parameter);
        } else if (style === 'deepObject') {
          this.handleDeepObject(req, queryString, name, schema);
        } else if (style === 'form' && !explode && schema.type === 'object') {
          const value = req.query[name];
          if (typeof value === 'string') {
            const kvPairs = this.csvToKeyValuePairs(value);
            if (kvPairs) {
              req.query[name] = kvPairs;
              return;
            }
          }
          this.parseJsonAndMutateRequest(req, parameter.in, name);
        } else {
          this.parseJsonAndMutateRequest(req, parameter.in, name);
        }
      } else if (type === 'array' && !explode) {
        const delimiter = ARRAY_DELIMITER[parameter.style];
        this.validateArrayDelimiter(delimiter, parameter);
        let rawValue: string | undefined;
        if (parameter.in === 'query' && delimiter === ',') {
          if (rawArrayValues === undefined) {
            rawArrayValues = /%2c/i.test(rawQueryString ?? '')
              ? this.parseRawQueryValues(rawQueryString)
              : null;
          }
          rawValue = rawArrayValues?.get(name);
        }
        this.parseJsonArrayAndMutateRequest(
          req,
          parameter.in,
          name,
          delimiter,
          rawValue,
        );
      } else if (type === 'array' && explode) {
        this.explodeJsonArrayAndMutateRequest(req, parameter.in, name);
      } else if (style === 'form' && explode) {
        this.handleFormExplode(req, name, <SchemaObject>schema, parameter);
      }
    });
  }

  private handleDeepObject(
    req: Request,
    qs: string,
    name: string,
    schema: SchemaObject,
  ): void {
    const getDefaultSchemaValue = () => {
      let defaultValue;

      if (schema.default !== undefined) {
        defaultValue = schema.default;
      } else if (schema.properties) {
        Object.entries(schema.properties).forEach(([k, v]) => {
          // Handle recursive objects
          defaultValue ??= {};
          if (v['default']) {
            defaultValue[k] = v['default'];
          }
        });
      } else {
        ['allOf', 'oneOf', 'anyOf'].forEach((key) => {
          if (schema[key]) {
            schema[key].forEach((s) => {
              if (s.$ref) {
                const compiledSchema = this.ajv.getSchema(s.$ref);
                // as any -> https://stackoverflow.com/a/23553128
                defaultValue =
                  defaultValue === undefined
                    ? (compiledSchema.schema as any).default
                    : defaultValue;
              } else {
                defaultValue =
                  defaultValue === undefined ? s.default : defaultValue;
              }
            });
          }
        });
      }

      return defaultValue;
    };

    const value = req.query?.[name];
    if (!value) {
      req.query[name] = getDefaultSchemaValue();
    } else if (
      this.arrayProperties &&
      typeof value === 'object' &&
      !Array.isArray(value)
    ) {
      const fields = this.arrayProperties.get(name);
      if (fields) {
        for (const key of Object.keys(value)) {
          const nullable = fields.get(key);
          if (nullable === undefined) continue;
          const item = value[key];
          // Leave empty nullable values for Ajv to coerce to null.
          if (typeof item === 'string' && !(nullable && item === '')) {
            value[key] = [item];
          }
        }
      }
    }
    this.parseJsonAndMutateRequest(req, 'query', name);
    // TODO handle url encoded?
  }

  private handleContent(
    req: Request,
    name: string,
    parameter: ParameterObject,
  ): void {
    /**
     * Per the OpenAPI3 spec:
     * A map containing the representations for the parameter. The key is the media type
     * and the value describes it. The map MUST only contain one entry.
     * https://github.com/OAI/OpenAPI-Specification/blob/master/versions/3.0.2.md#parameterContent
     */
    const contentType = Object.keys(parameter.content)[0];
    const parsedContentType = contentTypeParser.parse(contentType);
    const parsedMediaType = mediaTypeParser.parse(parsedContentType.type);

    const { subtype, suffix } = parsedMediaType;
    const isMediaTypeJson = [subtype, suffix].includes('json');
    if (!isMediaTypeJson) return;
    if (parameter.in !== 'query') {
      // Handlers already receive other values (e.g. strings) as they were sent.
      const field = REQUEST_FIELDS[parameter.in];
      if (!this.parsedSchema[field]?.jsonContainers?.has(name)) return;
      // Middleware such as cookie-parser may have decoded the value already.
      if (typeof req[field]?.[name] !== 'string') return;
    }
    this.parseJsonAndMutateRequest(req, parameter.in, name);
  }

  private handleFormExplode(
    req: Request,
    name: string,
    schema: SchemaObject,
    parameter: ParameterObject,
  ): void {
    // fetch the keys used for this kind of explode
    const type = schema.type;
    const hasXOf = schema['allOf'] || schema['oneOf'] || schema['anyOf'];
    const properties = hasXOf
      ? xOfProperties(schema)
      : type === 'object'
        ? Object.keys(schema.properties ?? {})
        : [];

    this.explodedJsonObjectAndMutateRequest(
      req,
      parameter.in,
      name,
      properties,
      schema,
    );

    function xOfProperties(schema: Schema): string[] {
      return ['allOf', 'oneOf', 'anyOf'].reduce((acc, key) => {
        if (!schema.hasOwnProperty(key)) {
          return acc;
        } else {
          const foundProperties = schema[key].reduce((acc2, obj) => {
            return obj.type === 'object'
              ? acc2.concat(...Object.keys(obj.properties ?? {}))
              : acc2;
          }, []);
          return foundProperties.length > 0
            ? acc.concat(...foundProperties)
            : acc;
        }
      }, []);
    }
  }

  private parseJsonAndMutateRequest(
    req: Request,
    $in: string,
    name: string,
  ): void {
    /**
     * support json in request params, query, headers and cookies
     * like this filter={"type":"t-shirt","color":"blue"}
     *
     * https://swagger.io/docs/specification/describing-parameters/#schema-vs-content
     */
    const field = REQUEST_FIELDS[$in];
    if (req[field]?.[name]) {
      try {
        const value = req[field][name];
        const json = JSON.parse(value);
        req[field][name] = json;
      } catch (e) {
        // NOOP If parsing failed but _should_ contain JSON, validator will catch it.
        // May contain falsely flagged parameter (e.g. input was object OR string)
      }
    }
  }

  /**
   * used for !explode array parameters
   * @param req
   * @param $in
   * @param name
   * @param delimiter
   * @param rawValue the undecoded query value, if it contains an encoded comma
   * @private
   */
  private parseJsonArrayAndMutateRequest(
    req: Request,
    $in: string,
    name: string,
    delimiter: string,
    rawValue?: string,
  ): void {
    /**
     * array deserialization for query and params
     * filter=foo,bar,baz
     * filter=foo|bar|baz
     * filter=foo%20bar%20baz
     */
    const field = REQUEST_FIELDS[$in];
    const value = req[field]?.[name];
    if (typeof value === 'string' && value.length > 0) {
      req[field][name] =
        (delimiter === ',' && this.splitRawValue(rawValue, value)) ||
        value.split(delimiter);
    } else if (
      (typeof value === 'number' || typeof value === 'boolean') &&
      $in === 'query' &&
      (delimiter === '|' || delimiter === ' ')
    ) {
      // Custom query parsers can return a single typed item, including 0 or false.
      req[field][name] = [value];
    }
  }

  /**
   * Splits a raw query value on its literal commas, then decodes each item, so
   * that %2C stays part of an item. Spaces and pipes have to be encoded in a
   * URL, so those delimiters are split after decoding instead.
   */
  private splitRawValue(
    rawValue: string | undefined,
    value: string,
  ): string[] | undefined {
    if (rawValue === undefined) return;
    const items = rawValue
      .split(',')
      .map((item) => decodeQueryComponent(item.replace(/\+/g, ' ')));
    // Keep the value from the app's query parser if it decoded it differently,
    // e.g. qs leaves the whole value encoded when one escape is malformed.
    return items.join(',') === value ? items : undefined;
  }

  // TODO is this method still necessary with the new qs processing introduced in the express-5 support
  // (Try removing it)
  private explodedJsonObjectAndMutateRequest(
    req: Request,
    $in: string,
    name: string,
    properties: string[],
    schema: SchemaObject,
  ): void {
    // forcing convert to object if scheme describes param as object + explode
    // for easy validation, keep the schema but update whereabouts of its sub components
    const field = REQUEST_FIELDS[$in];
    if (req[field]) {
      // check if there is at least one of the nested properties before creating the root property
      const atLeastOne = properties.some((p) => {
        return Object.prototype.hasOwnProperty.call(req[field], p);
      });
      if (atLeastOne) {
        req[field][name] = {};
        properties.forEach((property) => {
          if (req[field][property]) {
            const schema = this.parsedSchema[field];
            const type = schema.properties[name].properties?.[property]?.type;
            const value = req[field][property];
            const coercedValue =
              type === 'array' && !Array.isArray(value) ? [value] : value;
            req[field][name][property] = coercedValue;
            delete req[field][property];
          }
        });
      }
    }
  }

  private explodeJsonArrayAndMutateRequest(
    req: Request,
    $in: string,
    name: string,
  ): void {
    /**
     * forcing convert to array if scheme describes param as array + explode
     */
    const field = REQUEST_FIELDS[$in];
    if (req[field]?.[name] && !Array.isArray(req[field][name])) {
      const value = [req[field][name]];
      req[field][name] = value;
    }
  }

  private isObjectOrXOf(schema: Schema): boolean {
    const schemaHasObject = (schema) => {
      if (!schema) return false;
      if (schema.$ref) return true;
      const { type, allOf, oneOf, anyOf } = schema;
      return (
        type === 'object' ||
        [].concat(allOf, oneOf, anyOf).some(schemaHasObject)
      );
    };
    return schemaHasObject(schema);
  }

  private validateArrayDelimiter(
    delimiter: string,
    parameter: ParameterObject,
  ): void {
    if (!delimiter) {
      const message = `Parameter 'style' has incorrect value '${parameter.style}' for [${parameter.name}]`;
      throw new BadRequest({
        path: `.query.${parameter.name}`,
        message: message,
      });
    }
  }

  private validateReservedCharacters(
    name: string,
    pairs: Map<string, string[]>,
    allowComma: boolean = false,
  ) {
    const vs = pairs.get(name);
    if (!vs) return;
    for (const v of vs) {
      const svs = allowComma ? (v ?? '').split(',') : [v];
      for (const sv of svs) {
        if (sv?.match(RESERVED_CHARS)) {
          const message = `Parameter '${name}' must be url encoded. Its value may not contain reserved characters.`;
          throw new BadRequest({ path: `/query/${name}`, message: message });
        }
      }
    }
  }

  private parseQueryStringUndecoded(qs: string): Map<string, string[]> {
    if (!qs) return new Map<string, string[]>();
    const q = qs.replace('?', '');
    return q.split('&').reduce((m, p) => {
      const [k, v] = p.split('=');
      m.set(k, m.get(k) ?? []);
      m.get(k)!.push(v);
      return m;
    }, new Map<string, string[]>());
  }

  /**
   * Maps each decoded parameter name to its undecoded value. Repeated names
   * keep the first value, as Express already turns those into an array.
   */
  private parseRawQueryValues(qs: string): Map<string, string> {
    const values = new Map<string, string>();
    for (const part of qs.split('&')) {
      const eq = part.indexOf('=');
      if (eq === -1) continue;
      const name = decodeQueryComponent(part.slice(0, eq).replace(/\+/g, ' '));
      if (!values.has(name)) values.set(name, part.slice(eq + 1));
    }
    return values;
  }

  private csvToKeyValuePairs(
    csvString: string,
  ): Record<string, string> | undefined {
    const hasBrace = csvString.split('{').length > 1;
    const items = csvString.split(',');

    if (hasBrace) {
      // if it has a brace, we assume its JSON and skip creating k v pairs
      // TODO improve json check, but ensure its cheap
      return;
    }

    if (items.length % 2 !== 0) {
      // if the number of elements is not event,
      // then we do not have k v pairs, so return undefined
      return;
    }

    const result = {};

    for (let i = 0; i < items.length - 1; i += 2) {
      result[items[i]] = items[i + 1];
    }

    return result;
  }

  /**
   * Handles query parameters with bracket notation.
   * @param query The query parameters object to process
   * @returns The processed query parameters object
   */
  private handleBracketNotationQueryFields(query: { [key: string]: any }): {
    [key: string]: any;
  } {
    const { properties = {} } = this.parsedSchema.query as SchemaObject;

    Object.keys(query).forEach((key) => {
      // Preserve exact query parameter names declared by this operation.
      if (
        !key.includes('[') ||
        Object.prototype.hasOwnProperty.call(properties, key)
      ) {
        return;
      }

      const normalizedKey = key.split('[')[0];
      // Express already decoded simple name[] values. Keep those values
      // instead of rebuilding a query string and parsing it again with qs.
      if (key === `${normalizedKey}[]`) {
        const value = query[key];
        query[normalizedKey] = Array.isArray(value) ? value : [value];
        delete query[key];
        return;
      }

      // qs turns more than 20 repeated values into an object. Allow the
      // values Express already collected without raising numeric index limits.
      const value = query[key];
      const parsed = parse(
        toBracketQueryString(key, value),
        Array.isArray(value) && value.length > 20 && !/\[\d+\]/.test(key)
          ? { arrayLimit: value.length }
          : undefined,
      );

      // Use the parsed value for the normalized key
      if (parsed[normalizedKey] !== undefined) {
        // If we already have a value for this key, merge the objects
        if (
          query[normalizedKey] &&
          typeof query[normalizedKey] === 'object' &&
          typeof parsed[normalizedKey] === 'object' &&
          !Array.isArray(parsed[normalizedKey])
        ) {
          query[normalizedKey] = {
            ...query[normalizedKey],
            ...parsed[normalizedKey],
          };
        } else {
          query[normalizedKey] = parsed[normalizedKey];
        }
      }

      // Remove the original bracketed key from the query
      delete query[key];
    });

    return query;
  }
}

/**
 * Rebuild a query-string fragment for a bracketed key without joining array
 * values or treating reserved characters in values as query delimiters.
 */
function toBracketQueryString(key: string, value: unknown): string {
  const values = Array.isArray(value) ? value : [value];
  return values
    .map((entry) => `${key}=${encodeBracketQueryValue(entry)}`)
    .join('&');
}

function encodeBracketQueryValue(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }
  return encodeURIComponent(String(value));
}
