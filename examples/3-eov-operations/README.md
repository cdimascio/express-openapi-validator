# Route requests with `operationHandlers`

[app.js](./app.js) sets `operationHandlers` to the example directory. The
validator uses [api.yaml](./api.yaml) to find each handler relative to that
directory. You don't need to register a separate Express route.

| Request | Handler module | Export |
| --- | --- | --- |
| `GET /v1/ping` | [routes/ping.js](./routes/ping.js) | `operationId: ping` |
| `GET /v1/pets` | [routes/pets.js](./routes/pets.js) | `x-eov-operation-id: pets#list` |

The `x-eov-operation-handler` field selects the module. If you supply both
`x-eov-operation-id` and `operationId`, the validator uses `x-eov-operation-id`
to select the export.

## Install

Run these commands from the example directory in a checkout of this repository. The `deps` script installs and compiles the local validator.

```shell
npm run deps && npm ci
```

## Run

From `3-eov-operations`, run

```shell
npm start
```

## Try the routes

In another terminal, check that the ping handler returns `pong`:

```shell
curl -i http://localhost:3000/v1/ping
```

The pets endpoint requires `type` (`dog` or `cat`) and `limit` (1 through 20).
Quote the URL so the shell passes both parameters to curl.

```shell
curl -i 'http://localhost:3000/v1/pets?type=dog&limit=1'
```

This returns HTTP 200 and a JSON array with one dog. Now omit both parameters:

```shell
curl -i http://localhost:3000/v1/pets
```

The validator returns HTTP 400 before calling the handler. You can inspect
the full specification at [http://localhost:3000/spec](http://localhost:3000/spec).
