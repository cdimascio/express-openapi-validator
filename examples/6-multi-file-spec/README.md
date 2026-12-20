# example

multi file spec example with express-openapi-validator

## Install

Run these commands from the example directory in a checkout of this repository. The `deps` script installs and compiles the local validator.

```shell
npm run deps && npm ci
```

## Run

From `6-multi-file-spec`, run

```shell
npm start
```

## Try

correct validation response with a multi-file spec
```
curl -s -XPOST localhost:3000/v1/queries -H 'content-type: application/json' -d '{}'|jq
{
  "message": "request/body must have required property 'id'",
  "errors": [
    {
      "path": "/body/id",
      "message": "must have required property 'id'",
      "errorCode": "required.openapi.validation"
    }
  ]
}
```

add the required id and it returns correct

```
curl -XPOST localhost:3000/v1/queries -H 'content-type: application/json' -d '{"id": 123}'  
{} # note this test server returns empty object upon valid request                                               
```