import { pathToRegexp } from 'path-to-regexp';
import { OpenAPIV3, OpenApiRequest, OpenApiRequestMetadata } from './types';
import { Spec, RouteMetadata, toExpressParams } from './openapi.spec.loader';

// Installed copies must agree on the last match, even if their serials collide.
// Keep it separate from public metadata that application hooks can copy.
const matchKey = Symbol.for('express-openapi-validator.routeMatch');

export function routeMatch(req: OpenApiRequest): OpenApiRequestMetadata {
  return req[matchKey];
}

export interface RoutePair {
  expressRoute: string;
  openApiRoute: string;
}
export class OpenApiContext {
  public readonly apiDoc: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1;
  public readonly expressRouteMap = {};
  public readonly openApiRouteMap = {};
  public readonly routes: RouteMetadata[] = [];
  public readonly ignoreUndocumented: boolean;
  public readonly useRequestUrl: boolean;
  public readonly serial: number;
  // Serial numbers can repeat across separately installed copies of the library.
  public readonly requestMetadata = new WeakSet<OpenApiRequestMetadata>();
  private readonly basePaths: string[];
  private readonly staticBasePaths: string[] = [];
  private readonly templatedBasePaths: string[] = [];
  private templatedMatchersCaseInsensitive: RegExp[] = null;
  private templatedMatchersCaseSensitive: RegExp[] = null;
  private readonly ignorePaths: RegExp | Function;

  constructor(
    spec: Spec,
    ignorePaths: RegExp | Function,
    ignoreUndocumented: boolean = false,
    useRequestUrl = false,
  ) {
    this.apiDoc = spec.apiDoc;
    this.basePaths = spec.basePaths;
    for (const bp of spec.basePaths) {
      if (bp.includes('{')) {
        this.templatedBasePaths.push(toExpressParams(bp.replace(/\/$/, '')));
      } else {
        this.staticBasePaths.push(bp);
      }
    }
    this.routes = spec.routes;
    this.ignorePaths = ignorePaths;
    this.ignoreUndocumented = ignoreUndocumented;
    this.buildRouteMaps(spec.routes);
    this.useRequestUrl = useRequestUrl;
    // 5.7.2 installs serial-only response hooks even on ignored routes.
    // Keep public matches outside its positive range. Current installations
    // can still share a serial, so ownership also requires the saved match.
    this.serial = -spec.serial;
  }

  public recordMatch(req: OpenApiRequest, match: OpenApiRequestMetadata) {
    req[matchKey] = match;
    this.requestMetadata.add(match);
  }

  public isManagedRoute(path: string, caseSensitive = false): boolean {
    for (const bp of this.staticBasePaths) {
      if (path.startsWith(bp) && !this.shouldIgnoreRoute(path)) {
        return true;
      }
    }
    if (this.templatedBasePaths.length > 0) {
      for (const regexp of this.getTemplatedMatchers(caseSensitive)) {
        if (regexp.test(path) && !this.shouldIgnoreRoute(path)) {
          return true;
        }
      }
    }
    return false;
  }

  private getTemplatedMatchers(caseSensitive: boolean): RegExp[] {
    if (caseSensitive) {
      if (!this.templatedMatchersCaseSensitive) {
        this.templatedMatchersCaseSensitive = this.templatedBasePaths.map(
          (bp) => pathToRegexp(bp, { end: false, sensitive: true }).regexp,
        );
      }
      return this.templatedMatchersCaseSensitive;
    }
    if (!this.templatedMatchersCaseInsensitive) {
      this.templatedMatchersCaseInsensitive = this.templatedBasePaths.map(
        (bp) => pathToRegexp(bp, { end: false, sensitive: false }).regexp,
      );
    }
    return this.templatedMatchersCaseInsensitive;
  }

  public shouldIgnoreRoute(path: string) {
    return typeof this.ignorePaths === 'function' ? this.ignorePaths(path) : this.ignorePaths?.test(path);
  }

  public routePair(route: string): RoutePair {
    const methods = this.methods(route);
    if (methods) {
      return {
        expressRoute: methods._expressRoute,
        openApiRoute: methods._openApiRoute,
      };
    }
    return null;
  }

  private methods(route: string) {
    const expressRouteMethods = this.expressRouteMap[route];
    if (expressRouteMethods) return expressRouteMethods;
    const openApiRouteMethods = this.openApiRouteMap[route];
    return openApiRouteMethods;
  }

  // side-effecting builds express/openapi route maps
  private buildRouteMaps(routes: RouteMetadata[]): void {
    for (const route of routes) {
      const { basePath, expressRoute, openApiRoute, method } = route;
      const routeMethods = this.expressRouteMap[expressRoute];
      const pathKey = openApiRoute.substring(basePath.length);
      const schema = this.apiDoc.paths[pathKey][method.toLowerCase()];
      if (routeMethods) {
        routeMethods[route.method] = schema;
      } else {
        const { basePath, openApiRoute, expressRoute } = route;
        const routeMethod = { [route.method]: schema };
        const routeDetails = {
          basePath,
          _openApiRoute: openApiRoute,
          _expressRoute: expressRoute,
          ...routeMethod,
        };
        this.expressRouteMap[route.expressRoute] = routeDetails;
        this.openApiRouteMap[route.openApiRoute] = routeDetails;
      }
    }
  }
}
