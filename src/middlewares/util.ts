import type { ErrorObject } from 'ajv-draft-04';
import { Request } from 'express';
import { ValidationError } from '../framework/types';

export class ContentType {
  public readonly mediaType: string = null;
  public readonly isWildCard: boolean;
  public readonly parameters: { charset?: string, boundary?: string } & Record<string, string> = {};
  private constructor(contentType: string | null) {
    if (contentType) {
      const parameterRegExp = /;\s*([^=]+)=([^;]+)/g;
      const paramMatches = contentType.matchAll(parameterRegExp)
      if (paramMatches) {
        this.parameters = {};
        for (let match of paramMatches) {
          const key = match[1].toLowerCase();
          let value = match[2];

          if (key === 'charset') {
            // charset parameter is case insensitive
            // @see [rfc2046, Section 4.1.2](https://www.rfc-editor.org/rfc/rfc2046#section-4.1.2)
            value = value.toLowerCase();
          }
          this.parameters[key] = value;
        };
      }
      this.mediaType = contentType.split(';')[0].toLowerCase().trim();
      this.isWildCard = RegExp(/^[a-z]+\/\*$/).test(contentType);
    }
  }
  private static readonly json = ContentType.fixed('application/json');
  private static readonly jsonUtf8 = ContentType.fixed(
    'application/json; charset=utf-8',
  );
  private normalized?: string;

  // Precompute only these fixed headers. Never retain arbitrary request values.
  private static fixed(header: string): ContentType {
    const type = new ContentType(header);
    type.normalized = type.normalize();
    Object.freeze(type.parameters);
    Object.freeze(type);
    return type;
  }

  public static from(req: Request): ContentType {
    const header = req.headers['content-type'];
    if (header === 'application/json') return ContentType.json;
    if (
      header === 'application/json; charset=utf-8' ||
      header === 'application/json; charset=UTF-8' ||
      header === 'application/json;charset=utf-8' ||
      header === 'application/json;charset=UTF-8'
    ) return ContentType.jsonUtf8;
    return new ContentType(header);
  }

  public static fromString(type: string): ContentType {
    return new ContentType(type);
  }

  public equivalents(): ContentType[] {
    const types: ContentType[] = [];
    if (!this.mediaType) {
      return types;
    }
    types.push(new ContentType(this.mediaType));

    if (!this.parameters['charset']) {
      types.push(new ContentType(`${this.normalize(['charset'])}; charset=utf-8`));
    }
    return types;
  }

  public normalize(excludeParams?: string[]): string {
    if (!excludeParams && this.normalized) return this.normalized;
    excludeParams ??= ['boundary'];
    let parameters = '';
    Object.keys(this.parameters)
      .sort()
      .forEach((key) => {
        if (!excludeParams.includes(key)) {
          parameters += `; ${key}=${this.parameters[key]}`                  
        }
      });
    if (this.mediaType)
      return this.mediaType + parameters;
  }
}

/**
 * (side-effecting) modifies the errors object
 * TODO - do this some other way
 * @param errors
 */
export function augmentAjvErrors(errors: ErrorObject[] = []): ErrorObject[] {
  errors.forEach((e) => {
    if (e.keyword === 'enum') {
      const params: any = e.params;
      const allowedEnumValues = params?.allowedValues;
      e.message = !!allowedEnumValues
        ? `${e.message}: ${allowedEnumValues.join(', ')}`
        : e.message;
    }
  });
  const serDesPaths = new Set<string>();
  return errors.filter((e) => {
    if (serDesPaths.has(e.schemaPath)) {
      return false;
    }
    if (e.params['x-eov-res-serdes']) {
      // If response serialization failed,
      // silence additional errors about not being a string.
      serDesPaths.add(e.schemaPath.replace('x-eov-res-serdes', 'x-eov-type'));
    }
    return true;
  });
}
export function ajvErrorsToValidatorError(
  status: number,
  errors: ErrorObject[],
): ValidationError {
  return {
    status,
    errors: errors.map((e) => {
      const params: any = e.params;
      const required =
        params?.missingProperty &&
        e.instancePath + '/' + params.missingProperty;
      const additionalProperty =
        params?.additionalProperty &&
        e.instancePath + '/' + params.additionalProperty;
      const unevaluatedProperty =
        params?.unevaluatedProperty &&
        e.instancePath + '/' + params.unevaluatedProperty;
      const path =
        required ?? additionalProperty ?? unevaluatedProperty ?? e.instancePath ?? e.schemaPath;
      return {
        path,
        message: e.message,
        errorCode: `${e.keyword}.openapi.validation`,
      };
    }),
  };
}

export const deprecationWarning =
  process.env.NODE_ENV !== 'production' ? console.warn : () => {};

// Preserve declaration order and the last spelling of each normalized type.
export function indexResponseContent(expectedTypes: string[]) {
  const index = new Map<string, string>();
  for (const type of expectedTypes) {
    index.set(ContentType.fromString(type).normalize(), type);
  }
  return index;
}

/**
 * Match accepted media types against the declared response types.
 * @param accepts Media types to try in order.
 * @param expectedTypes Response declarations in specification order.
 * @param expectedTypesMap Optional normalized index of those same declarations.
 */
export const findResponseContent = function (
  accepts: string[],
  expectedTypes: string[],
  expectedTypesMap = indexResponseContent(expectedTypes),
): string {
  // if accepts are supplied, try to find a match, and use its validator
  for (const accept of accepts) {
    const act = ContentType.fromString(accept);
    const normalizedCT = act.normalize();
    if (normalizedCT === '*/*') {
      return expectedTypes[0];
    } else if (expectedTypesMap.has(normalizedCT)) {
      return normalizedCT;
    } else if (expectedTypesMap.has(act.mediaType)) {
      return act.mediaType;
    } else if (act.isWildCard) {
      // wildcard of type application/*
      const [type] = normalizedCT.split('/', 1);

      for (const expectedType of expectedTypesMap) {
        if (new RegExp(`^${type}\/.+$`).test(expectedType[0])) {
          return expectedType[1];
        }
      }
    } else {
      for (const expectedType of expectedTypes) {
        const ect = ContentType.fromString(expectedType);
        if (ect.mediaType === act.mediaType) {
          return expectedType;
        }
      }
    }
  }
  return null;
};

export const zipObject = (keys, values) =>
  keys.reduce((acc, key, idx) => {
    acc[key] = values[idx]
    return acc
  }, {})
