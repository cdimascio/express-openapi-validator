import { ContentType } from '../util';
import {
  OpenAPIV3,
  BodySchema,
  UnsupportedMediaType,
} from '../../framework/types';

export interface BodySelection {
  schema: BodySchema;
  encoding?: OpenAPIV3.MediaTypeObject['encoding'];
}

interface Declaration extends BodySelection {
  order: number;
}

export class BodySchemaParser {
  // A missing body still needs the parameter validator for this operation.
  private readonly noBody: BodySelection = { schema: {} };
  private readonly exact = new Map<string, Declaration>();
  private readonly utf8Aliases = new Map<string, Declaration>();
  private readonly wildcards = new Map<string, BodySelection>();
  private readonly fallback?: BodySelection;
  private readonly hasContent: boolean;
  private readonly optional: boolean;

  constructor(operation: OpenAPIV3.OperationObject) {
    const body = operation.requestBody as OpenAPIV3.RequestBodyObject;
    this.optional = body?.required === false;
    this.hasContent = !!body?.content;
    if (!this.hasContent) return;
    let order = 0;
    for (const [type, media] of Object.entries(body.content)) {
      const ct = ContentType.fromString(type);
      const name = ct.normalize();
      const entry = {
        schema: media.schema ?? {},
        encoding: media.encoding,
        order: order++,
      };
      // Normalization can collapse multiple declarations. The first wins.
      if (!this.exact.has(name)) this.exact.set(name, entry);
      if (ct.parameters.charset === 'utf-8') {
        const alias = ct.normalize(['boundary', 'charset']);
        if (!this.utf8Aliases.has(alias)) this.utf8Aliases.set(alias, entry);
      }
      // Index application/* by application to avoid building keys per request.
      if (ct.isWildCard) this.wildcards.set(type.slice(0, -2), entry);
      if (type === '*/*') this.fallback = entry;
    }

    // A UTF-8 request falls back to plain JSON only in the absence of an
    // explicit UTF-8 declaration. Both keys then share one compiled handler.
    const json = this.exact.get('application/json');
    const utf8 = 'application/json; charset=utf-8';
    if (json && !this.exact.has(utf8)) this.exact.set(utf8, json);
  }

  public parse(path: string, contentType: ContentType): BodySelection {
    if (!this.hasContent) return this.noBody;
    const normalized = contentType.normalize();
    const exact = this.exact.get(normalized);
    if (exact) return exact;
    // Without parameters or UTF-8 aliases, the exact lookup already covered
    // all equivalents. Otherwise prefer the earliest matching declaration.
    if (
      contentType.mediaType &&
      (normalized !== contentType.mediaType || this.utf8Aliases.size)
    ) {
      const generic = this.exact.get(contentType.mediaType);
      const alias =
        !contentType.parameters.charset && this.utf8Aliases.get(normalized);
      if (alias && (!generic || alias.order < generic.order)) return alias;
      if (generic) return generic;
    }
    if (this.wildcards.size && normalized) {
      const slash = normalized.indexOf('/');
      if (slash > 0 && slash < normalized.length - 1) {
        const wildcard = this.wildcards.get(normalized.slice(0, slash));
        if (wildcard) return wildcard;
      }
    }
    if (this.fallback) return this.fallback;

    const missing = normalized === 'not_provided';
    if ((normalized === undefined || missing) && this.optional)
      return this.noBody;
    throw new UnsupportedMediaType({
      path,
      message: missing
        ? 'media type not specified'
        : `unsupported media type ${normalized}`,
    });
  }
}
