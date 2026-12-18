import { ContentType } from '../util';
import {
  OpenAPIV3,
  BodySchema,
  UnsupportedMediaType,
} from '../../framework/types';

export interface BodySelection {
  schema: BodySchema;
}

export class BodySchemaParser {
  // A missing body still needs the parameter validator for this operation.
  private readonly noBody: BodySelection = { schema: {} };
  private readonly declarations: Array<
    BodySelection & { type: string; normalized: string }
  >;
  private readonly optional: boolean;

  constructor(operation: OpenAPIV3.OperationObject) {
    // The preprocessor has already resolved request body references.
    const body = operation.requestBody as OpenAPIV3.RequestBodyObject;
    this.optional = body?.required === false;
    this.declarations =
      body?.content &&
      Object.entries(body.content).map(([type, media]) => ({
        type,
        normalized: ContentType.fromString(type).normalize(),
        schema: media.schema ?? {},
      }));
  }

  public parse(path: string, contentType: ContentType): BodySelection {
    if (!this.declarations) return this.noBody;

    const normalized = contentType.normalize();
    const exact = this.declarations.find((d) => d.normalized === normalized);
    if (exact) return exact;

    // Preserve declaration order for equivalent types, then prefer type/* over */*.
    const equivalents = contentType.equivalents().map((t) => t.normalize());
    const equivalent = this.declarations.find((d) =>
      equivalents.includes(d.normalized),
    );
    if (equivalent) return equivalent;

    const prefix = /^([a-z]+)\/.+$/.exec(normalized);
    if (prefix) {
      const wildcard = this.declarations.find(
        (d) => d.type === prefix[1] + '/*',
      );
      if (wildcard) return wildcard;
    }
    const any = this.declarations.find((d) => d.type === '*/*');
    if (any) return any;

    const missing = normalized === 'not_provided';
    if ((normalized === undefined || missing) && this.optional) return this.noBody;
    throw new UnsupportedMediaType({
      path,
      message: missing
        ? 'media type not specified'
        : `unsupported media type ${normalized}`,
    });
  }
}
