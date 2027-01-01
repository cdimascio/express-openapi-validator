import { stringify, Token, TokenData } from 'path-to-regexp';
import { dereferenceParameter } from '../middlewares/parsers/util';
import { localTarget } from '../middlewares/parsers/schema.traverser';
import { OpenAPIFramework } from './index';
import {
  OpenAPIFrameworkAPIContext,
  OpenAPIV3,
  OpenAPIFrameworkArgs,
} from './types';

export interface Spec {
  apiDoc: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1;
  basePaths: string[];
  routes: RouteMetadata[];
  serial: number;
}

export interface RouteMetadata {
  basePath: string;
  expressRoute: string;
  openApiRoute: string;
  method: string;
  pathParams: string[];
}

interface DiscoveredRoutes {
  apiDoc: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1;
  basePaths: string[];
  routes: RouteMetadata[];
  serial: number;
}

// Keep suffixed wildcards behind static filenames and ordinary parameters.
// A quoted wildcard name may itself contain dots. Whole-segment wildcards
// retain their existing order.
const routeSortKey = (route: string) => {
  const key = route.replace(/\/:/g, '/~');
  return key.includes('/*')
    ? key.replace(/\/\*(?=(?:[^"/.]+|"[^/]*")\.)/g, '/\uffff')
    : key;
};

export const sortRoutes = (r1, r2) => {
  const e1 = routeSortKey(r1.expressRoute);
  const e2 = routeSortKey(r2.expressRoute);
  if (e1.startsWith(e2)) return -1;
  else if (e2.startsWith(e1)) return 1;
  return e1 > e2 ? 1 : -1;
};

// Uniquely identify the Spec that is emitted
let serial = 0;

export class OpenApiSpecLoader {
  private readonly framework: OpenAPIFramework;
  constructor(opts: OpenAPIFrameworkArgs) {
    this.framework = new OpenAPIFramework(opts);
  }

  public async load(): Promise<Spec> {
    return this.discoverRoutes();
  }

  private async discoverRoutes(): Promise<DiscoveredRoutes> {
    const routes: RouteMetadata[] = [];
    const toExpressParams = this.toExpressParams;
    // const basePaths = this.framework.basePaths;
    // let apiDoc: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1 = null;
    // let basePaths: string[] = null;
    const { apiDoc, basePaths } = await this.framework.initialize({
      visitApi(ctx: OpenAPIFrameworkAPIContext): void {
        const apiDoc = ctx.getApiDoc();
        const basePaths = ctx.basePaths;
        // Bundling retains Path Item references. Resolve aliases before route
        // discovery so the metadata and the later schema preprocessor agree.
        for (const [path, item] of Object.entries(apiDoc.paths ?? {})) {
          if (!item.$ref) continue;
          let target = item;
          const seen = new Set<OpenAPIV3.PathItemObject>();
          while (target.$ref) {
            if (seen.has(target)) {
              throw new Error(`Circular path item reference at ${path}`);
            }
            seen.add(target);
            const resolved = localTarget<OpenAPIV3.PathItemObject>(
              apiDoc,
              target.$ref,
            );
            if (
              !resolved ||
              typeof resolved !== 'object' ||
              Array.isArray(resolved)
            ) {
              throw new Error(
                `Cannot resolve path item reference ${target.$ref} at ${path}`,
              );
            }
            target = resolved;
          }
          apiDoc.paths[path] = target;
        }
        for (const bpa of basePaths) {
          const bp = bpa.replace(/\/$/, '');
          if (apiDoc.paths) {
            for (const [path, methods] of Object.entries(apiDoc.paths)) {
              for (const [method, schema] of Object.entries(methods)) {
                if (
                  method.startsWith('x-') ||
                  ['parameters', 'summary', 'description'].includes(method)
                ) {
                  continue;
                }

                const pathParams = [
                  ...(schema.parameters ?? []),
                  ...(methods.parameters ?? []),
                ]
                  .map(param => dereferenceParameter(apiDoc, param))
                  .filter(param => param.in === 'path')
                  .map(param => param.name);

                const openApiRoute = `${bp}${path}`;
                const expressRoute = toExpressParams(openApiRoute, pathParams);

                routes.push({
                  basePath: bp,
                  expressRoute,
                  openApiRoute,
                  method: method.toUpperCase(),
                  pathParams: Array.from(new Set(pathParams)),
                });
              }
            }
          }
        }
      },
    });

    routes.sort(sortRoutes);

    serial = serial + 1;
    return {
      apiDoc,
      basePaths,
      routes,
      serial
    };
  }

  private toExpressParams(path: string, pathParams: string[]): string {
    // convert an openapi path template to a path-to-regexp route
    // /path/{id} => /path/:id
    // /path/{path}* => /path/*path
    // /path/{path}(*) => /path/*path
    // /path/*path => /path/*path
    // /path/{file}*.json => /path/*file.json
    // all other characters match literally. stringify escapes the ones
    // path-to-regexp treats as syntax, e.g. ( ) * + ? ! [ ] { } :
    // /People('{name}') => /People\(':name'\)
    // Only complete markers can precede a literal extension. Keep the
    // legacy optional parentheses at segment boundaries.
    const params =
      /(?<=\/)(?:{([^}]+)}(?:\*|\(\*\)|\(?\*\)?(?=\/|$))|\*(\w+))(?=\/|$|\.[^/{}]+(?:\/|$))|{([^}]+)}/g;
    const tokens: Token[] = [];
    const addText = (value: string) => {
      if (value) tokens.push({ type: 'text', value });
    };
    let textStart = 0;
    let match: RegExpExecArray | null;
    while ((match = params.exec(path))) {
      const [found, wildcard, rawWildcard, param] = match;
      // A raw *file.json can also be a literal filename. Only bind it
      // when the operation declares file and no other segment binds it.
      if (
        rawWildcard &&
        path[params.lastIndex] === '.' &&
        (!pathParams.includes(rawWildcard) ||
          path.includes(`{${rawWildcard}}`) ||
          path.split('/').includes(`*${rawWildcard}`))
      ) {
        continue;
      }
      addText(path.slice(textStart, match.index));
      tokens.push(
        param
          ? { type: 'param', name: param }
          : { type: 'wildcard', name: wildcard ?? rawWildcard },
      );
      textStart = match.index + found.length;
    }
    addText(path.slice(textStart));
    return stringify(new TokenData(tokens));
  }
}
