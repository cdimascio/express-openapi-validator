# example

example using express-openapi-validator with custom operation resolver

## Install

Run these commands from the example directory in a checkout of this repository. The `deps` script installs and compiles the local validator.

```shell
npm run deps && npm ci
```

## Run

From `5-custom-operation-resolver`, run

```shell
npm start
```

## Try

```shell
## call ping
curl http://localhost:3000/v1/ping

## call pets
## the call below should return 400 since it requires additional parameters
curl http://localhost:3000/v1/pets
```

## Resolve handlers by operation ID

This example uses the built-in `resolvers.modulePathResolver`. The operation ID
`pets.list` selects the `list` export from `routes/pets.js`.

To customize the lookup, replace `resolver: resolvers.modulePathResolver` in
`app.js` with the following function. The third argument supplies the OpenAPI
document. Remove the server base path before looking up the operation.

```js
resolver(handlersPath, route, apiDoc) {
  const key = route.openApiRoute.slice(route.basePath.length);
  const operation = apiDoc.paths[key][route.method.toLowerCase()];
  const [controller, method] = operation.operationId.split('.');
  const handler = require(path.join(handlersPath, controller))[method];
  if (typeof handler !== 'function') {
    throw new Error(`Missing handler for ${operation.operationId}`);
  }
  return handler;
}
```
