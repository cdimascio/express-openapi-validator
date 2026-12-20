# example

example using express-openapi-validator with auto-wiring via `operationHandlers`

## Install

Use Node.js 24 for Babel 8. Run these commands from the example directory in a checkout of this repository. The `deps` script installs and compiles the local validator.

```shell
npm run deps && npm ci
```

## Run

From `4-eov-operations-babel`, run

```shell
npm start
```

Use `npm run dev` to watch the source files. Babel converts the named and default exports in `src/routes` to CommonJS for the operation resolver.

## Try

```shell
## call ping
curl http://localhost:3000/v1/ping

## call pets
## the call below should return 400 since it requires additional parameters
curl http://localhost:3000/v1/pets
```
