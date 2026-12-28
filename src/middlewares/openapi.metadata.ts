import { zipObject } from './util';
import { pathToRegexp } from 'path-to-regexp';
import { Response, NextFunction } from 'express';
import { OpenApiContext } from '../framework/openapi.context';
import {
  BadRequest,
  MethodNotAllowed,
  NotFound,
  OpenApiRequest,
  OpenApiRequestHandler,
  OpenApiRequestMetadata,
  OpenAPIV3,
} from '../framework/types';
import { httpMethods } from './parsers/schema.preprocessor';

export function applyOpenApiMetadata(
  openApiContext: OpenApiContext,
  responseApiDoc: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1,
): OpenApiRequestHandler {
  // Preserve the loader's route order and keep matchers local to this spec.
  const routes = Object.entries(openApiContext.expressRouteMap);
  const matchersByOptions = new Map<string, ReturnType<typeof pathToRegexp>[]>();

  return (req: OpenApiRequest, res: Response, next: NextFunction): void => {
    // note base path is empty when path is fully qualified i.e. req.path.startsWith('')
    const path = req.path.startsWith(req.baseUrl)
      ? req.path
      : `${req.baseUrl}/${req.path}`;
    if (openApiContext.shouldIgnoreRoute(path)) {
      return next();
    }
    const matched = lookupRoute(req, openApiContext.useRequestUrl);
    if (matched) {
      const { expressRoute, openApiRoute, pathParams, schema } = matched;
      if (!schema) {
        // Prevents validation for routes which match on path but mismatch on method
        if (openApiContext.ignoreUndocumented) {
          return next();
        }
        throw new MethodNotAllowed({
          path: req.path,
          message: `${req.method} method not allowed`,
          headers: {
            Allow: Object.keys(openApiContext.openApiRouteMap[openApiRoute])
              .filter((key) => httpMethods.has(key.toLowerCase()))
              .join(', '),
          },
        });
      }
      req.openapi = {
        expressRoute: expressRoute,
        openApiRoute: openApiRoute,
        pathParams: pathParams,
        schema: schema,
        serial: openApiContext.serial,
      };
      openApiContext.recordMatch(req, matched);
      req.params = pathParams;
      if (responseApiDoc) {
        // add the response schema if validating responses
        (<any>req.openapi)._responseSchema = (<any>matched)._responseSchema;
      }
    } else if (
      openApiContext.isManagedRoute(path) &&
      !openApiContext.ignoreUndocumented
    ) {
      throw new NotFound({
        path: req.path,
        message: 'not found',
      });
    }
    next();
  };

  function lookupRoute(
    req: OpenApiRequest,
    useRequestUrl: boolean,
  ): OpenApiRequestMetadata {
    const path = (useRequestUrl ? req.url : req.originalUrl).split('?')[0];
    const strict = !!req.app.enabled('strict routing');
    const sensitive = !!req.app.enabled('case sensitive routing');
    const optionsKey = `${strict}-${sensitive}`;
    let matchers = matchersByOptions.get(optionsKey);
    if (!matchers) {
      matchers = [];
      matchersByOptions.set(optionsKey, matchers);
    }

    for (let i = 0; i < routes.length; i++) {
      // Compile only routes reached by the scan, as in the uncached lookup.
      if (!matchers[i]) {
        const pathOpts = { sensitive, strict };
        matchers[i] = pathToRegexp(routes[i][0], pathOpts);
      }
      const { regexp, keys } = matchers[i];
      const matchedRoute = regexp.exec(path);
      if (matchedRoute) {
        const [expressRoute, methods] = routes[i];
        const { openApiRoute } = openApiContext.routePair(expressRoute);
        const pathKey = openApiRoute.substring((<any>methods).basePath.length);
        const pathItem = openApiContext.apiDoc.paths[pathKey];
        let method = req.method.toLowerCase();
        // Express answers HEAD with the GET handler, so validate it as a GET.
        // With ignoreUndocumented, an undocumented HEAD is still skipped.
        if (
          method === 'head' &&
          !pathItem.head &&
          !openApiContext.ignoreUndocumented
        ) {
          method = 'get';
        }
        const schema = pathItem[method];
        const _schema = responseApiDoc?.paths[pathKey][method];
        const paramKeys = keys.map((k) => k.name);
        try {
          const paramsVals = matchedRoute.slice(1).map(decodeURIComponent);
          const pathParams = zipObject(paramKeys, paramsVals);

          const r = {
            schema,
            expressRoute,
            openApiRoute,
            pathParams,
            serial: -1,
          };
          (<any>r)._responseSchema = _schema;
          return r;
        } catch (error) {
          throw new BadRequest({
            path: req.path,
            message: `malformed uri'`,
          });
        }
      }
    }

    return null;
  }
}
