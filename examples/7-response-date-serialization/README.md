# example

## Install

Run these commands from the example directory in a checkout of this repository. The `deps` script installs and compiles the local validator.

```shell
npm run deps && npm ci
```

## Run

From `7-response-date-serialization`, run

```shell
npm start
```

## Try

Both handlers return a JavaScript `Date`. With response validation enabled,
the schema format determines how `created_at` is serialized.

```shell
# ISO timestamp with time and timezone
curl http://localhost:3000/v1/date-time

# Calendar date in YYYY-MM-DD format
curl http://localhost:3000/v1/date
```
