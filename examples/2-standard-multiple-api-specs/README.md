# example

simple example using express-openapi-validator

## Install

Run these commands from the example directory in a checkout of this repository. The `deps` script installs and compiles the local validator.

```shell
npm run deps && npm ci
```

## Run

From `2-standard-multiple-api-specs`, run

```shell
npm start
```

## Try both API versions

```shell
# Each version accepts its own query parameters.
curl 'http://localhost:3000/v1/pets?type=cat&limit=1'
curl 'http://localhost:3000/v2/pets?pet_type=kitty'

# Both requests return 400 because the parameter names belong to the other version.
curl -i 'http://localhost:3000/v1/pets?pet_type=kitty&limit=1'
curl -i 'http://localhost:3000/v2/pets?type=cat'
```
