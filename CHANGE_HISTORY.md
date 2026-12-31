## <small>5.9.4 (2026-12-31)</small>

* ch ([251ff15](https://github.com/cdimascio/express-openapi-validator/commit/251ff15))
* fix: preserve encoded commas in non-exploded query arrays (#1336) ([bce5292](https://github.com/cdimascio/express-openapi-validator/commit/bce5292)), closes [#1336](https://github.com/cdimascio/express-openapi-validator/issues/1336)
* fix: serialize nested OpenAPI 3.1 nullable strings in responses (#1341) ([2522552](https://github.com/cdimascio/express-openapi-validator/commit/2522552)), closes [#1341](https://github.com/cdimascio/express-openapi-validator/issues/1341)
## <small>5.9.4 (2026-12-31)</small>

* ch ([c474ad9](https://github.com/cdimascio/express-openapi-validator/commit/c474ad9))
* fix: preserve encoded commas in non-exploded query arrays (#1336) ([bce5292](https://github.com/cdimascio/express-openapi-validator/commit/bce5292)), closes [#1336](https://github.com/cdimascio/express-openapi-validator/issues/1336)
## <small>5.9.3 (2026-12-30)</small>

* fix: classify content parameters once and keep decoded values ([3a270ea](https://github.com/cdimascio/express-openapi-validator/commit/3a270ea))
* fix: guard JSON content classification from dynamic reference cycles (#1332) ([721faec](https://github.com/cdimascio/express-openapi-validator/commit/721faec)), closes [#1332](https://github.com/cdimascio/express-openapi-validator/issues/1332)
* fix: include error code for empty query parameter values (#1322) ([e3c04fe](https://github.com/cdimascio/express-openapi-validator/commit/e3c04fe)), closes [#1322](https://github.com/cdimascio/express-openapi-validator/issues/1322)
* fix: leave encoded slashes in deepObject schema references to Ajv (#1330) ([0dd387a](https://github.com/cdimascio/express-openapi-validator/commit/0dd387a)), closes [#1330](https://github.com/cdimascio/express-openapi-validator/issues/1330)
* fix: leave self-referencing content schemas unparsed ([dcb353b](https://github.com/cdimascio/express-openapi-validator/commit/dcb353b))
* fix: normalize OpenAPI 3.1 deepObject properties declared with type ["array"] (#1333) ([c7127cb](https://github.com/cdimascio/express-openapi-validator/commit/c7127cb)), closes [#1333](https://github.com/cdimascio/express-openapi-validator/issues/1333)
* fix: normalize single values for deepObject array properties (#1318) ([1ebeee3](https://github.com/cdimascio/express-openapi-validator/commit/1ebeee3)), closes [#1318](https://github.com/cdimascio/express-openapi-validator/issues/1318) [#657](https://github.com/cdimascio/express-openapi-validator/issues/657) [#657](https://github.com/cdimascio/express-openapi-validator/issues/657)
* fix: parse JSON content parameters in headers, paths and cookies ([0efced3](https://github.com/cdimascio/express-openapi-validator/commit/0efced3))
* fix: resolve content schema references within their $id resource ([e6d47c1](https://github.com/cdimascio/express-openapi-validator/commit/e6d47c1))



## <small>5.9.2 (2026-12-27)</small>

* fix: apply default style to header and cookie array parameters (#1314) ([a78584a](https://github.com/cdimascio/express-openapi-validator/commit/a78584a)), closes [#1314](https://github.com/cdimascio/express-openapi-validator/issues/1314) [#1313](https://github.com/cdimascio/express-openapi-validator/issues/1313)
* fix: deserialize the items of inline array parameters (#873) (#1315) ([c6f2803](https://github.com/cdimascio/express-openapi-validator/commit/c6f2803)), closes [#873](https://github.com/cdimascio/express-openapi-validator/issues/873) [#1315](https://github.com/cdimascio/express-openapi-validator/issues/1315) [#873](https://github.com/cdimascio/express-openapi-validator/issues/873) [#873](https://github.com/cdimascio/express-openapi-validator/issues/873) [#873](https://github.com/cdimascio/express-openapi-validator/issues/873)
* fix: encode bundled references into templated paths (#1316) ([67cc206](https://github.com/cdimascio/express-openapi-validator/commit/67cc206)), closes [#1316](https://github.com/cdimascio/express-openapi-validator/issues/1316)
* fix: ignore OpenAPI 3.0 nullable without a local type (#1309) ([12334cc](https://github.com/cdimascio/express-openapi-validator/commit/12334cc)), closes [#1309](https://github.com/cdimascio/express-openapi-validator/issues/1309)
* fix: preserve chained parameter deserializers after #1315 (#1319) ([0d2da86](https://github.com/cdimascio/express-openapi-validator/commit/0d2da86)), closes [#1315](https://github.com/cdimascio/express-openapi-validator/issues/1315) [#1319](https://github.com/cdimascio/express-openapi-validator/issues/1319)
* fix: preserve literal bracketed query parameter names (#1285) ([f7252a6](https://github.com/cdimascio/express-openapi-validator/commit/f7252a6)), closes [#1285](https://github.com/cdimascio/express-openapi-validator/issues/1285)
* fix: preserve more than 20 repeated deepObject query values (#1320) ([0471709](https://github.com/cdimascio/express-openapi-validator/commit/0471709)), closes [#1320](https://github.com/cdimascio/express-openapi-validator/issues/1320)
* fix: support bracket-notation array query params with Express v5 default parser (#1310) ([7b1e1ae](https://github.com/cdimascio/express-openapi-validator/commit/7b1e1ae)), closes [#1310](https://github.com/cdimascio/express-openapi-validator/issues/1310)
* fix(3.1): serialize array items when type is an array of types (#1177) (#1312) ([0f547ba](https://github.com/cdimascio/express-openapi-validator/commit/0f547ba)), closes [#1177](https://github.com/cdimascio/express-openapi-validator/issues/1177) [#1312](https://github.com/cdimascio/express-openapi-validator/issues/1312)
* Explain how the operation handlers example resolves requests (#1317) ([6860f4e](https://github.com/cdimascio/express-openapi-validator/commit/6860f4e)), closes [#1317](https://github.com/cdimascio/express-openapi-validator/issues/1317)
* v5.9.1 ([fa76391](https://github.com/cdimascio/express-openapi-validator/commit/fa76391))
* perf: precompute allowed query parameter names per request validator (#1308) ([3accc95](https://github.com/cdimascio/express-openapi-validator/commit/3accc95)), closes [#1308](https://github.com/cdimascio/express-openapi-validator/issues/1308)
* perf: reuse declared response media type lookups per status (#1307) ([0e88770](https://github.com/cdimascio/express-openapi-validator/commit/0e88770)), closes [#1307](https://github.com/cdimascio/express-openapi-validator/issues/1307)



## <small>5.9.1 (2026-12-26)</small>

* fix: apply default style to header and cookie array parameters (#1314) ([a78584a](https://github.com/cdimascio/express-openapi-validator/commit/a78584a)), closes [#1314](https://github.com/cdimascio/express-openapi-validator/issues/1314) [#1313](https://github.com/cdimascio/express-openapi-validator/issues/1313)
* fix: encode bundled references into templated paths (#1316) ([67cc206](https://github.com/cdimascio/express-openapi-validator/commit/67cc206)), closes [#1316](https://github.com/cdimascio/express-openapi-validator/issues/1316)
* fix: ignore OpenAPI 3.0 nullable without a local type (#1309) ([12334cc](https://github.com/cdimascio/express-openapi-validator/commit/12334cc)), closes [#1309](https://github.com/cdimascio/express-openapi-validator/issues/1309)
* fix: preserve literal bracketed query parameter names (#1285) ([f7252a6](https://github.com/cdimascio/express-openapi-validator/commit/f7252a6)), closes [#1285](https://github.com/cdimascio/express-openapi-validator/issues/1285)
* fix(3.1): serialize array items when type is an array of types (#1177) (#1312) ([0f547ba](https://github.com/cdimascio/express-openapi-validator/commit/0f547ba)), closes [#1177](https://github.com/cdimascio/express-openapi-validator/issues/1177) [#1312](https://github.com/cdimascio/express-openapi-validator/issues/1312)
* perf: precompute allowed query parameter names per request validator (#1308) ([3accc95](https://github.com/cdimascio/express-openapi-validator/commit/3accc95)), closes [#1308](https://github.com/cdimascio/express-openapi-validator/issues/1308)
* perf: reuse declared response media type lookups per status (#1307) ([0e88770](https://github.com/cdimascio/express-openapi-validator/commit/0e88770)), closes [#1307](https://github.com/cdimascio/express-openapi-validator/issues/1307)



## 5.9.0 (2026-12-21)

* fix: preserve directional requirements across composed schemas (#1305) ([83df74b](https://github.com/cdimascio/express-openapi-validator/commit/83df74b)), closes [#1305](https://github.com/cdimascio/express-openapi-validator/issues/1305)
* bench: compare validator timing, media selection and retained heap across builds (#1298) ([e9f6278](https://github.com/cdimascio/express-openapi-validator/commit/e9f6278)), closes [#1298](https://github.com/cdimascio/express-openapi-validator/issues/1298)
* docs: remove 5.7.2 upgrade notes from README ([3dd5257](https://github.com/cdimascio/express-openapi-validator/commit/3dd5257))

### Upgrade considerations

- Requests can omit `readOnly` fields and responses can omit `writeOnly` fields when the flag and requirement appear in separate inline `allOf` branches.
- Requests that violate enclosing constraints on a discriminated schema or constraints next to a schema `$ref` in OpenAPI 3.1 may now return HTTP 400. OpenAPI 3.0 continues to ignore reference siblings.
- Missing required bodies and unparsed JSON bodies can now return HTTP 400. Register a body parser that handles your API’s JSON media types, including vendor types, before the validator. An absent optional body can pass even when its schema requires properties.

## <small>5.8.2 (2026-12-20)</small>

* fix: upgrade the OpenAPI reference parser while preserving CommonJS and Jest compatibility (#1304) ([8c0d333](https://github.com/cdimascio/express-openapi-validator/commit/8c0d333)), closes [#1304](https://github.com/cdimascio/express-openapi-validator/issues/1304)
* Chore/refresh examples 581 (#1303) ([3dc3c7d](https://github.com/cdimascio/express-openapi-validator/commit/3dc3c7d)), closes [#1303](https://github.com/cdimascio/express-openapi-validator/issues/1303)



2026-12-20
===================



##  (2026-12-20)

* fix: restore wildcard path parameters before filename extensions (#1302) ([5b0e390](https://github.com/cdimascio/express-openapi-validator/commit/5b0e390)), closes [#1302](https://github.com/cdimascio/express-openapi-validator/issues/1302)
* v5.7.2 ([0594369](https://github.com/cdimascio/express-openapi-validator/commit/0594369))
* v5.8.0 (#1301) ([a4e380d](https://github.com/cdimascio/express-openapi-validator/commit/a4e380d)), closes [#1301](https://github.com/cdimascio/express-openapi-validator/issues/1301)
* perf: bound validation caches by operation and declared media type (#1291) ([fb2ae6c](https://github.com/cdimascio/express-openapi-validator/commit/fb2ae6c)), closes [#1291](https://github.com/cdimascio/express-openapi-validator/issues/1291)
* perf: reuse compiled route matchers per middleware and routing configuration (#1290) ([6fa9cb0](https://github.com/cdimascio/express-openapi-validator/commit/6fa9cb0)), closes [#1290](https://github.com/cdimascio/express-openapi-validator/issues/1290)
* docs: record 20-route HTTP benchmark for matcher reuse (#1292) ([42c5417](https://github.com/cdimascio/express-openapi-validator/commit/42c5417)), closes [#1292](https://github.com/cdimascio/express-openapi-validator/issues/1292)



## 5.8.0 (2026-12-19)

* perf: bound validation caches by operation and declared media type (#1291) ([fb2ae6c](https://github.com/cdimascio/express-openapi-validator/commit/fb2ae6c))

### Performance

Request and response validators now reuse cache entries across equivalent media types. In a local benchmark with 250 JSON profiles, each cache held one entry, down from 250 in 5.7.2. Plain JSON validation took 38% less time. Some fixed-profile workloads took up to 11% longer. See [#1291](https://github.com/cdimascio/express-openapi-validator/pull/1291) for measurements and limitations.

### Upgrade considerations

- Nested parameter references now enforce constraints consistently. Previously accepted invalid requests may return HTTP 400.
- OpenAPI 3.1 parameter schemas honor constraints and defaults alongside `$ref`. OpenAPI 3.0 ignores sibling fields.
- Explicit scalar types alongside referenced `anyOf` alternatives now preserve the intended type. Without an explicit sibling type, coercion can still depend on branch order.
- Treat `req.openapi.serial` as opaque. New instances use negative values to avoid collisions with older response hooks.

## 5.7.2 (2026-12-18)

### Route matching

[PR #1290](https://github.com/cdimascio/express-openapi-validator/pull/1290) reuses compiled route patterns across requests. No configuration changes are needed.

In a [local benchmark](benchmark/route-cpu.js) with 20 GET routes, the server used **36% less CPU time per request** than v5.7.1.

| Metric | v5.7.1 | With #1290 |
| --- | ---: | ---: |
| Server CPU time per request | 45.7 µs | 29.3 µs |
| Throughput | 23,900 requests/s | 39,700 requests/s |
| Client p95 latency | 0.73 ms | 0.45 ms |

These are medians of six runs per version on an Apple M3 Pro with Node.js 24.0.1 and Express 5.2.1. Each run used 10 concurrent local clients, 10,000 warm-up requests and 30,000 measured requests. Traffic was evenly split across 10 static and 10 parameterized paths. The app validated requests and responses against OpenAPI 3.1 and returned small JSON objects from memory. Results will vary with route mix, handler work and I/O.

##  (2026-12-13)

* v5.7.1 update deps and fix audits (#1288) ([e2a8299](https://github.com/cdimascio/express-openapi-validator/commit/e2a8299)), closes [#1288](https://github.com/cdimascio/express-openapi-validator/issues/1288)



##  (2026-12-13)

* fix: escape literal characters in path templates (#1276) ([5591675](https://github.com/cdimascio/express-openapi-validator/commit/5591675)), closes [#1276](https://github.com/cdimascio/express-openapi-validator/issues/1276)
* fix: handle valueless  query params (#1258) ([2548e53](https://github.com/cdimascio/express-openapi-validator/commit/2548e53)), closes [#1258](https://github.com/cdimascio/express-openapi-validator/issues/1258)
* fix: package.json & package-lock.json to reduce vulnerabilities ([b9a6b0a](https://github.com/cdimascio/express-openapi-validator/commit/b9a6b0a))
* fix: return attempted security scheme error ([e3f068b](https://github.com/cdimascio/express-openapi-validator/commit/e3f068b))
* chore(deps-dev): bump ajv in /examples/3-eov-operations ([eab9ba4](https://github.com/cdimascio/express-openapi-validator/commit/eab9ba4))
* chore(deps-dev): bump flatted from 3.3.3 to 3.4.2 in /examples/9-nestjs ([b8c952f](https://github.com/cdimascio/express-openapi-validator/commit/b8c952f))
* chore(deps-dev): bump flatted in /examples/3-eov-operations ([2bd63e9](https://github.com/cdimascio/express-openapi-validator/commit/2bd63e9))
* chore(deps-dev): bump morgan from 1.10.1 to 1.11.0 (#1224) ([42434fb](https://github.com/cdimascio/express-openapi-validator/commit/42434fb)), closes [#1224](https://github.com/cdimascio/express-openapi-validator/issues/1224)
* chore(deps): bump ajv and express-openapi-validator ([acf202b](https://github.com/cdimascio/express-openapi-validator/commit/acf202b))
* chore(deps): bump ajv from 8.17.1 to 8.18.0 in /examples/1-standard ([d01ec74](https://github.com/cdimascio/express-openapi-validator/commit/d01ec74))
* chore(deps): bump ajv in /examples/6-multi-file-spec ([1010cc7](https://github.com/cdimascio/express-openapi-validator/commit/1010cc7))
* chore(deps): bump body-parser from 2.3.0 to 2.4.0 in /examples/9-nestjs (#1269) ([bf8b678](https://github.com/cdimascio/express-openapi-validator/commit/bf8b678)), closes [#1269](https://github.com/cdimascio/express-openapi-validator/issues/1269)
* chore(deps): bump body-parser, @nestjs/core, @nestjs/platform-express and @nestjs/testing (#1223) ([068a820](https://github.com/cdimascio/express-openapi-validator/commit/068a820)), closes [#1223](https://github.com/cdimascio/express-openapi-validator/issues/1223)
* chore(deps): bump fast-uri from 3.0.6 to 3.1.4 (#1222) ([7d487b0](https://github.com/cdimascio/express-openapi-validator/commit/7d487b0)), closes [#1222](https://github.com/cdimascio/express-openapi-validator/issues/1222)
* chore(deps): bump fast-uri in /examples/2-standard-multiple-api-specs (#1220) ([040130b](https://github.com/cdimascio/express-openapi-validator/commit/040130b)), closes [#1220](https://github.com/cdimascio/express-openapi-validator/issues/1220)
* chore(deps): bump fast-uri in /examples/3-eov-operations (#1221) ([56b61a9](https://github.com/cdimascio/express-openapi-validator/commit/56b61a9)), closes [#1221](https://github.com/cdimascio/express-openapi-validator/issues/1221)
* chore(deps): bump fast-uri in /examples/5-custom-operation-resolver (#1233) ([c17d005](https://github.com/cdimascio/express-openapi-validator/commit/c17d005)), closes [#1233](https://github.com/cdimascio/express-openapi-validator/issues/1233)
* chore(deps): bump fast-uri in /examples/6-multi-file-spec (#1219) ([737d176](https://github.com/cdimascio/express-openapi-validator/commit/737d176)), closes [#1219](https://github.com/cdimascio/express-openapi-validator/issues/1219)
* chore(deps): bump minimatch in /examples/9-nestjs ([5074b9a](https://github.com/cdimascio/express-openapi-validator/commit/5074b9a))
* chore(deps): bump multer from 2.0.1 to 2.1.1 in /examples/1-standard ([a740f6e](https://github.com/cdimascio/express-openapi-validator/commit/a740f6e))
* chore(deps): bump multer in /examples/2-standard-multiple-api-specs ([cbcf4e9](https://github.com/cdimascio/express-openapi-validator/commit/cbcf4e9))
* chore(deps): bump multer in /examples/5-custom-operation-resolver ([0b53031](https://github.com/cdimascio/express-openapi-validator/commit/0b53031))
* chore(deps): bump multer in /examples/6-multi-file-spec ([1dc4e66](https://github.com/cdimascio/express-openapi-validator/commit/1dc4e66))
* chore(deps): bump qs from 6.14.1 to 6.14.2 in /examples/9-nestjs ([0f4ece4](https://github.com/cdimascio/express-openapi-validator/commit/0f4ece4))
* chore(deps): bump qs from 6.14.1 to 6.15.0 in /examples/1-standard (#1141) ([606f70d](https://github.com/cdimascio/express-openapi-validator/commit/606f70d)), closes [#1141](https://github.com/cdimascio/express-openapi-validator/issues/1141)
* chore(deps): bump qs from 6.14.2 to 6.15.2 ([d6bcbb5](https://github.com/cdimascio/express-openapi-validator/commit/d6bcbb5))
* chore(deps): bump ws from 7.5.10 to 7.5.13 in /examples/9-nestjs (#1225) ([726e0ca](https://github.com/cdimascio/express-openapi-validator/commit/726e0ca)), closes [#1225](https://github.com/cdimascio/express-openapi-validator/issues/1225)
* Create instructions.md ([03f1111](https://github.com/cdimascio/express-openapi-validator/commit/03f1111))
* Remove deprecated `lodash.get` package ([3ae180b](https://github.com/cdimascio/express-openapi-validator/commit/3ae180b))
* Update src/middlewares/openapi.security.ts ([a2b3350](https://github.com/cdimascio/express-openapi-validator/commit/a2b3350))
* Update src/middlewares/openapi.security.ts ([130429c](https://github.com/cdimascio/express-openapi-validator/commit/130429c))
* Update src/middlewares/openapi.security.ts ([fb2fd52](https://github.com/cdimascio/express-openapi-validator/commit/fb2fd52))
* Update src/middlewares/openapi.security.ts ([7d46ce0](https://github.com/cdimascio/express-openapi-validator/commit/7d46ce0))
* docs: repair contributor workflow instructions ([6436ec9](https://github.com/cdimascio/express-openapi-validator/commit/6436ec9))
* test: cover Xquik OpenAPI 3.1 security ([2643716](https://github.com/cdimascio/express-openapi-validator/commit/2643716))



##  (2026-01-20)

* upgrades multer from 1.x to 2.0.0, impacting multer.ErrorCodes type (now ErrorCode) ([d9da257](https://github.com/cdimascio/express-openapi-validator/commit/d9da257))
* v5.6.1 ([3ea686d](https://github.com/cdimascio/express-openapi-validator/commit/3ea686d))
* v5.6.1 ([58e7a16](https://github.com/cdimascio/express-openapi-validator/commit/58e7a16))
* v5.6.1 ([0acdd7a](https://github.com/cdimascio/express-openapi-validator/commit/0acdd7a))
* v5.6.2 ([f6953b6](https://github.com/cdimascio/express-openapi-validator/commit/f6953b6))
* chore(deps): bump body-parser in /examples/1-standard ([8271f2c](https://github.com/cdimascio/express-openapi-validator/commit/8271f2c))
* chore(deps): bump js-yaml in /examples/4-eov-operations-babel ([02f35a3](https://github.com/cdimascio/express-openapi-validator/commit/02f35a3))
* chore(deps): bump multer in /examples/6-multi-file-spec ([38af363](https://github.com/cdimascio/express-openapi-validator/commit/38af363))
* chore(deps): bump on-headers and morgan in /examples/6-multi-file-spec (#1103) ([6493afe](https://github.com/cdimascio/express-openapi-validator/commit/6493afe)), closes [#1103](https://github.com/cdimascio/express-openapi-validator/issues/1103)
* chore(deps): bump qs and @nestjs/platform-express in /examples/9-nestjs ([97b5aff](https://github.com/cdimascio/express-openapi-validator/commit/97b5aff))
* chore(deps): bump qs from 6.14.0 to 6.14.1 in /examples/1-standard (#1126) ([fd79836](https://github.com/cdimascio/express-openapi-validator/commit/fd79836)), closes [#1126](https://github.com/cdimascio/express-openapi-validator/issues/1126)
* fix: examples/4-eov-operations-babel/package.json & examples/4-eov-operations-babel/package-lock.jso ([81b4e5c](https://github.com/cdimascio/express-openapi-validator/commit/81b4e5c)), closes [#1123](https://github.com/cdimascio/express-openapi-validator/issues/1123)
* fix: package.json & package-lock.json to reduce vulnerabilities (#1127) ([48e08a7](https://github.com/cdimascio/express-openapi-validator/commit/48e08a7)), closes [#1127](https://github.com/cdimascio/express-openapi-validator/issues/1127)
* fix: upgrade @apidevtools/json-schema-ref-parser from 14.0.3 to 14.1.0 (#1104) ([ff51b76](https://github.com/cdimascio/express-openapi-validator/commit/ff51b76)), closes [#1104](https://github.com/cdimascio/express-openapi-validator/issues/1104)



##  (2026-01-17)

* v5.6.1 ([58e7a16](https://github.com/cdimascio/express-openapi-validator/commit/58e7a16))
* v5.6.1 ([0acdd7a](https://github.com/cdimascio/express-openapi-validator/commit/0acdd7a))
* fix: package.json & package-lock.json to reduce vulnerabilities (#1127) ([48e08a7](https://github.com/cdimascio/express-openapi-validator/commit/48e08a7)), closes [#1127](https://github.com/cdimascio/express-openapi-validator/issues/1127)
* fix: upgrade @apidevtools/json-schema-ref-parser from 14.0.3 to 14.1.0 (#1104) ([ff51b76](https://github.com/cdimascio/express-openapi-validator/commit/ff51b76)), closes [#1104](https://github.com/cdimascio/express-openapi-validator/issues/1104)
* chore(deps): bump on-headers and morgan in /examples/6-multi-file-spec (#1103) ([6493afe](https://github.com/cdimascio/express-openapi-validator/commit/6493afe)), closes [#1103](https://github.com/cdimascio/express-openapi-validator/issues/1103)



##  (2025-09-06)

* Add deep discriminator support (#1106) ([0c4fe03](https://github.com/cdimascio/express-openapi-validator/commit/0c4fe03)), closes [#1106](https://github.com/cdimascio/express-openapi-validator/issues/1106)
* Dependency bump for snyk and npm vulnerabilities (#1099) ([99c370c](https://github.com/cdimascio/express-openapi-validator/commit/99c370c)), closes [#1099](https://github.com/cdimascio/express-openapi-validator/issues/1099)
* chore(deps): bump cookie and express (#1029) ([e76e354](https://github.com/cdimascio/express-openapi-validator/commit/e76e354)), closes [#1029](https://github.com/cdimascio/express-openapi-validator/issues/1029)
* chore(deps): bump form-data from 3.0.1 to 3.0.4 in /examples/9-nestjs (#1097) ([a582000](https://github.com/cdimascio/express-openapi-validator/commit/a582000)), closes [#1097](https://github.com/cdimascio/express-openapi-validator/issues/1097)
* chore(deps): bump multer in /examples/4-eov-operations-babel (#1091) ([4f97239](https://github.com/cdimascio/express-openapi-validator/commit/4f97239)), closes [#1091](https://github.com/cdimascio/express-openapi-validator/issues/1091)
* chore(deps): bump on-headers and morgan (#1094) ([167b7e1](https://github.com/cdimascio/express-openapi-validator/commit/167b7e1)), closes [#1094](https://github.com/cdimascio/express-openapi-validator/issues/1094)
* fix: examples/2-standard-multiple-api-specs/package.json & examples/2-standard-multiple-api-specs/pa ([41a3821](https://github.com/cdimascio/express-openapi-validator/commit/41a3821)), closes [#1098](https://github.com/cdimascio/express-openapi-validator/issues/1098)
* fix: examples/3-eov-operations/package.json & examples/3-eov-operations/package-lock.json to reduce  ([574187f](https://github.com/cdimascio/express-openapi-validator/commit/574187f)), closes [#1095](https://github.com/cdimascio/express-openapi-validator/issues/1095)
* fix: examples/4-eov-operations-babel/package.json & examples/4-eov-operations-babel/package-lock.jso ([4aab85d](https://github.com/cdimascio/express-openapi-validator/commit/4aab85d)), closes [#1100](https://github.com/cdimascio/express-openapi-validator/issues/1100)
* fix: upgrade @types/multer from 1.4.12 to 1.4.13 (#1092) ([ab6d1ab](https://github.com/cdimascio/express-openapi-validator/commit/ab6d1ab)), closes [#1092](https://github.com/cdimascio/express-openapi-validator/issues/1092)



##  (2025-07-27)

* throw provided exception example ([d2df3ed](https://github.com/cdimascio/express-openapi-validator/commit/d2df3ed))
* throw provided exception example ([307cddd](https://github.com/cdimascio/express-openapi-validator/commit/307cddd))
* v5.5.8 ([bcd119e](https://github.com/cdimascio/express-openapi-validator/commit/bcd119e))
* fix: package.json & package-lock.json to reduce vulnerabilities (#1096) ([2fc8a6a](https://github.com/cdimascio/express-openapi-validator/commit/2fc8a6a)), closes [#1096](https://github.com/cdimascio/express-openapi-validator/issues/1096)
* chore: upgrade @apidevtools/json-schema-ref-parser to v14.x (#1090) ([20077d2](https://github.com/cdimascio/express-openapi-validator/commit/20077d2)), closes [#1090](https://github.com/cdimascio/express-openapi-validator/issues/1090)
* chore(deps): bump multer and express-openapi-validator (#1085) ([ac16300](https://github.com/cdimascio/express-openapi-validator/commit/ac16300)), closes [#1085](https://github.com/cdimascio/express-openapi-validator/issues/1085)



##  (2025-06-11)

* fix(#1071): Fix query param validation for literal bracket notation in param names ([122ac9d](https://github.com/cdimascio/express-openapi-validator/commit/122ac9d))
* fix(#1071): Fix query param validation for literal bracket notation in param names (#1084) ([319b303](https://github.com/cdimascio/express-openapi-validator/commit/319b303)), closes [#1084](https://github.com/cdimascio/express-openapi-validator/issues/1084)
* upgrade example to 5.5.6 ([0b852b9](https://github.com/cdimascio/express-openapi-validator/commit/0b852b9))
* chore(deps): bump multer in /examples/2-standard-multiple-api-specs (#1082) ([631e4cc](https://github.com/cdimascio/express-openapi-validator/commit/631e4cc)), closes [#1082](https://github.com/cdimascio/express-openapi-validator/issues/1082)



##  (2025-06-07)

* allErrors default remains false for >-5 ([22ce174](https://github.com/cdimascio/express-openapi-validator/commit/22ce174))
* allErrors default remains false for >-5 ([901c8dd](https://github.com/cdimascio/express-openapi-validator/commit/901c8dd))
* allErrors default remains false for >-5 ([0671ed9](https://github.com/cdimascio/express-openapi-validator/commit/0671ed9))
* Delete test.txt ([ef8105c](https://github.com/cdimascio/express-openapi-validator/commit/ef8105c))
* fixes #1037 returns all errors, rather than just the first ([8fa449b](https://github.com/cdimascio/express-openapi-validator/commit/8fa449b)), closes [#1037](https://github.com/cdimascio/express-openapi-validator/issues/1037)
* v5.5.4 ([af80f33](https://github.com/cdimascio/express-openapi-validator/commit/af80f33))
* chore(deps): bump multer and express-openapi-validator (#1076) ([2c3a1e7](https://github.com/cdimascio/express-openapi-validator/commit/2c3a1e7)), closes [#1076](https://github.com/cdimascio/express-openapi-validator/issues/1076)
* chore(deps): bump multer from 2.0.0 to 2.0.1 in /examples/1-standard (#1080) ([d1f5ec5](https://github.com/cdimascio/express-openapi-validator/commit/d1f5ec5)), closes [#1080](https://github.com/cdimascio/express-openapi-validator/issues/1080)
* fix: examples/1-standard/package.json & examples/1-standard/package-lock.json to reduce vulnerabilit ([3810afc](https://github.com/cdimascio/express-openapi-validator/commit/3810afc)), closes [#1074](https://github.com/cdimascio/express-openapi-validator/issues/1074)
* fix: examples/2-standard-multiple-api-specs/package.json & examples/2-standard-multiple-api-specs/pa ([fc86598](https://github.com/cdimascio/express-openapi-validator/commit/fc86598)), closes [#1075](https://github.com/cdimascio/express-openapi-validator/issues/1075)



##  (2025-05-24)

* chore(deps): bump multer from 1.4.5-lts.2 to 2.0.0 (#1069) ([9426f16](https://github.com/cdimascio/express-openapi-validator/commit/9426f16)), closes [#1069](https://github.com/cdimascio/express-openapi-validator/issues/1069)



##  (2025-05-19)

* v5.5.2 ([9f640cf](https://github.com/cdimascio/express-openapi-validator/commit/9f640cf))
* fix: add qs as dependency (#1067) ([eef4922](https://github.com/cdimascio/express-openapi-validator/commit/eef4922)), closes [#1067](https://github.com/cdimascio/express-openapi-validator/issues/1067)



##  (2025-05-18)

* fixes 1064: type: object and explode: false in query parameter is not working as expected (#1066) ([7ff2fee](https://github.com/cdimascio/express-openapi-validator/commit/7ff2fee)), closes [#1066](https://github.com/cdimascio/express-openapi-validator/issues/1066)
* Update README.md ([d47f1f6](https://github.com/cdimascio/express-openapi-validator/commit/d47f1f6))
* Update README.md ([44e2d8f](https://github.com/cdimascio/express-openapi-validator/commit/44e2d8f))
* v5.5.1 ([306b2ea](https://github.com/cdimascio/express-openapi-validator/commit/306b2ea))



##  (2025-05-11)

* fix tests for node 24 ([e94cb27](https://github.com/cdimascio/express-openapi-validator/commit/e94cb27))
* Optimise Ajv cache usage (#1062) ([990995b](https://github.com/cdimascio/express-openapi-validator/commit/990995b)), closes [#1062](https://github.com/cdimascio/express-openapi-validator/issues/1062)
* Update README.md ([218a4b1](https://github.com/cdimascio/express-openapi-validator/commit/218a4b1))
* Update README.md ([c500595](https://github.com/cdimascio/express-openapi-validator/commit/c500595))
* Update README.md (#1059) ([b24a071](https://github.com/cdimascio/express-openapi-validator/commit/b24a071)), closes [#1059](https://github.com/cdimascio/express-openapi-validator/issues/1059)
* v 5.5.0-beta.2 - upgrades dependencies ([f2f6c37](https://github.com/cdimascio/express-openapi-validator/commit/f2f6c37))
* v5.5.0 ([3562d7b](https://github.com/cdimascio/express-openapi-validator/commit/3562d7b))
* v5.5.0 ([92f64c7](https://github.com/cdimascio/express-openapi-validator/commit/92f64c7))
* v5.5.0 ([81766f1](https://github.com/cdimascio/express-openapi-validator/commit/81766f1))
* v5.5.0-beta.1 ([a52b312](https://github.com/cdimascio/express-openapi-validator/commit/a52b312))



##  (2025-04-06)

* allow mutation for express 5 validaiton (#1043) ([a84f611](https://github.com/cdimascio/express-openapi-validator/commit/a84f611)), closes [#1043](https://github.com/cdimascio/express-openapi-validator/issues/1043)
* caches pre-processed resolved schemas ([85a2920](https://github.com/cdimascio/express-openapi-validator/commit/85a2920))
* handle req.query mutations for express 5 ([2e02653](https://github.com/cdimascio/express-openapi-validator/commit/2e02653))
* handle req.query mutations for express 5 ([86374a3](https://github.com/cdimascio/express-openapi-validator/commit/86374a3))
* handle req.query mutations for express 5 ([1d69d8a](https://github.com/cdimascio/express-openapi-validator/commit/1d69d8a))
* handle req.query mutations for express 5 ([456b0a8](https://github.com/cdimascio/express-openapi-validator/commit/456b0a8))
* update README ([4edacd8](https://github.com/cdimascio/express-openapi-validator/commit/4edacd8))
* Update README.md ([5e8e01b](https://github.com/cdimascio/express-openapi-validator/commit/5e8e01b))
* Update README.md ([f9d6747](https://github.com/cdimascio/express-openapi-validator/commit/f9d6747))
* v5.4.3 ([c7d61e4](https://github.com/cdimascio/express-openapi-validator/commit/c7d61e4))
* test(express-5): change routes in tests to new path route syntax (#1036) ([536e0b0](https://github.com/cdimascio/express-openapi-validator/commit/536e0b0)), closes [#1036](https://github.com/cdimascio/express-openapi-validator/issues/1036)



##  (2025-02-23)

* caches pre-processed resolved schemas ([ac02bdf](https://github.com/cdimascio/express-openapi-validator/commit/ac02bdf))



##  (2025-02-09)

* allow mutation for express 5 validaiton (#1043) ([0439224](https://github.com/cdimascio/express-openapi-validator/commit/0439224)), closes [#1043](https://github.com/cdimascio/express-openapi-validator/issues/1043)
* fix test ([97158fd](https://github.com/cdimascio/express-openapi-validator/commit/97158fd))
* Update README.md ([405a9ff](https://github.com/cdimascio/express-openapi-validator/commit/405a9ff))
* Update README.md ([64582e9](https://github.com/cdimascio/express-openapi-validator/commit/64582e9))



##  (2024-12-27)

* re-enable keywords now properly supported (#1031) ([83dac8a](https://github.com/cdimascio/express-openapi-validator/commit/83dac8a)), closes [#1031](https://github.com/cdimascio/express-openapi-validator/issues/1031)
* update deps ([6eb86a6](https://github.com/cdimascio/express-openapi-validator/commit/6eb86a6))
* v5.4.2 ([c811993](https://github.com/cdimascio/express-openapi-validator/commit/c811993))



##  (2024-12-27)

* fixes method res with path params (#1032) ([aa60f9c](https://github.com/cdimascio/express-openapi-validator/commit/aa60f9c)), closes [#1032](https://github.com/cdimascio/express-openapi-validator/issues/1032)
* Update README.md ([d43ec2e](https://github.com/cdimascio/express-openapi-validator/commit/d43ec2e))



##  (2024-12-26)

* update alpha 3.1 version ([cba4aac](https://github.com/cdimascio/express-openapi-validator/commit/cba4aac))
* v5.3.9 ([75531ae](https://github.com/cdimascio/express-openapi-validator/commit/75531ae))
* v5.4.0 ([34359d0](https://github.com/cdimascio/express-openapi-validator/commit/34359d0))
* feat(openapi): support OpenAPI version 3.1 (extends PR #882) (#1027) ([fc876a3](https://github.com/cdimascio/express-openapi-validator/commit/fc876a3)), closes [#882](https://github.com/cdimascio/express-openapi-validator/issues/882) [#1027](https://github.com/cdimascio/express-openapi-validator/issues/1027) [#1009](https://github.com/cdimascio/express-openapi-validator/issues/1009) [#1021](https://github.com/cdimascio/express-openapi-validator/issues/1021) [#1017](https://github.com/cdimascio/express-openapi-validator/issues/1017) [#1016](https://github.com/cdimascio/express-openapi-validator/issues/1016)
* fix: examples/4-eov-operations-babel/package.json & examples/4-eov-operations-babel/package-lock.jso ([8da3707](https://github.com/cdimascio/express-openapi-validator/commit/8da3707)), closes [#1021](https://github.com/cdimascio/express-openapi-validator/issues/1021)
* fix: examples/4-eov-operations-babel/package.json & examples/4-eov-operations-babel/package-lock.jso ([f6e6295](https://github.com/cdimascio/express-openapi-validator/commit/f6e6295)), closes [#972](https://github.com/cdimascio/express-openapi-validator/issues/972)
* fix: fix authHeader without `cookie-parser` middleware (#1003) ([17e91d5](https://github.com/cdimascio/express-openapi-validator/commit/17e91d5)), closes [#1003](https://github.com/cdimascio/express-openapi-validator/issues/1003) [#949](https://github.com/cdimascio/express-openapi-validator/issues/949)
* fix: package.json & package-lock.json to reduce vulnerabilities (#1017) ([e88a4ef](https://github.com/cdimascio/express-openapi-validator/commit/e88a4ef)), closes [#1017](https://github.com/cdimascio/express-openapi-validator/issues/1017)
* fix: upgrade @apidevtools/json-schema-ref-parser from 11.7.0 to 11.7.2 (#1006) ([a67802b](https://github.com/cdimascio/express-openapi-validator/commit/a67802b)), closes [#1006](https://github.com/cdimascio/express-openapi-validator/issues/1006)
* fix: upgrade express-openapi-validator from 5.3.6 to 5.3.7 (#1001) ([7a8fcc0](https://github.com/cdimascio/express-openapi-validator/commit/7a8fcc0)), closes [#1001](https://github.com/cdimascio/express-openapi-validator/issues/1001)
* fix: upgrade express-openapi-validator from 5.3.6 to 5.3.7 (#1008) ([831b648](https://github.com/cdimascio/express-openapi-validator/commit/831b648)), closes [#1008](https://github.com/cdimascio/express-openapi-validator/issues/1008)
* fix: upgrade express-openapi-validator from 5.3.7 to 5.3.8 (#1011) ([65c0e56](https://github.com/cdimascio/express-openapi-validator/commit/65c0e56)), closes [#1011](https://github.com/cdimascio/express-openapi-validator/issues/1011)
* fix: upgrade path-to-regexp from 8.1.0 to 8.2.0 (#1000) ([ed6a9b7](https://github.com/cdimascio/express-openapi-validator/commit/ed6a9b7)), closes [#1000](https://github.com/cdimascio/express-openapi-validator/issues/1000)
* chore(deps): bump cookie and express in /examples/3-eov-operations (#1002) ([f2aba32](https://github.com/cdimascio/express-openapi-validator/commit/f2aba32)), closes [#1002](https://github.com/cdimascio/express-openapi-validator/issues/1002)
* chore(deps): bump path-to-regexp and express in /examples/1-standard (#1016) ([4a3efff](https://github.com/cdimascio/express-openapi-validator/commit/4a3efff)), closes [#1016](https://github.com/cdimascio/express-openapi-validator/issues/1016)



##  (2024-10-30)

* fix: fix authHeader without `cookie-parser` middleware (#1003) ([17e91d5](https://github.com/cdimascio/express-openapi-validator/commit/17e91d5)), closes [#1003](https://github.com/cdimascio/express-openapi-validator/issues/1003) [#949](https://github.com/cdimascio/express-openapi-validator/issues/949)
* chore(deps): bump cookie and express in /examples/3-eov-operations (#1002) ([f2aba32](https://github.com/cdimascio/express-openapi-validator/commit/f2aba32)), closes [#1002](https://github.com/cdimascio/express-openapi-validator/issues/1002)



##  (2024-10-26)

* fix: add cookie support for HTTP bearer authentication (#949) ([00d070b](https://github.com/cdimascio/express-openapi-validator/commit/00d070b)), closes [#949](https://github.com/cdimascio/express-openapi-validator/issues/949)
* fix: examples/1-standard/package.json & examples/1-standard/package-lock.json to reduce vulnerabilit ([8ce7fda](https://github.com/cdimascio/express-openapi-validator/commit/8ce7fda)), closes [#986](https://github.com/cdimascio/express-openapi-validator/issues/986)
* fix: examples/2-standard-multiple-api-specs/package.json & examples/2-standard-multiple-api-specs/pa ([95f5f5a](https://github.com/cdimascio/express-openapi-validator/commit/95f5f5a)), closes [#987](https://github.com/cdimascio/express-openapi-validator/issues/987)
* fix: examples/3-eov-operations/package.json & examples/3-eov-operations/package-lock.json to reduce  ([e81222e](https://github.com/cdimascio/express-openapi-validator/commit/e81222e)), closes [#989](https://github.com/cdimascio/express-openapi-validator/issues/989)
* fix: examples/4-eov-operations-babel/package.json & examples/4-eov-operations-babel/package-lock.jso ([263c641](https://github.com/cdimascio/express-openapi-validator/commit/263c641)), closes [#994](https://github.com/cdimascio/express-openapi-validator/issues/994)
* fix: examples/4-eov-operations-babel/package.json & examples/4-eov-operations-babel/package-lock.jso ([e71b5fc](https://github.com/cdimascio/express-openapi-validator/commit/e71b5fc)), closes [#988](https://github.com/cdimascio/express-openapi-validator/issues/988)
* fix: package.json & package-lock.json to reduce vulnerabilities (#993) ([b6201c3](https://github.com/cdimascio/express-openapi-validator/commit/b6201c3)), closes [#993](https://github.com/cdimascio/express-openapi-validator/issues/993)
* fix: upgrade express-openapi-validator from 5.3.6 to 5.3.7 (#995) ([8cee5f9](https://github.com/cdimascio/express-openapi-validator/commit/8cee5f9)), closes [#995](https://github.com/cdimascio/express-openapi-validator/issues/995)
* Create SECURITY.md (#999) ([5e21e3f](https://github.com/cdimascio/express-openapi-validator/commit/5e21e3f)), closes [#999](https://github.com/cdimascio/express-openapi-validator/issues/999)
* example 6 enhancements ([789b43b](https://github.com/cdimascio/express-openapi-validator/commit/789b43b))
* Update README.md ([946aab8](https://github.com/cdimascio/express-openapi-validator/commit/946aab8))
* Update README.md ([f61c185](https://github.com/cdimascio/express-openapi-validator/commit/f61c185))
* chore(deps): bump body-parser and @nestjs/platform-express (#990) ([773f18e](https://github.com/cdimascio/express-openapi-validator/commit/773f18e)), closes [#990](https://github.com/cdimascio/express-openapi-validator/issues/990)
* chore(deps): bump cookie and cookie-parser (#996) ([9bd5177](https://github.com/cdimascio/express-openapi-validator/commit/9bd5177)), closes [#996](https://github.com/cdimascio/express-openapi-validator/issues/996)
* chore(deps): bump path-to-regexp (#997) ([e60d146](https://github.com/cdimascio/express-openapi-validator/commit/e60d146)), closes [#997](https://github.com/cdimascio/express-openapi-validator/issues/997)



##  (2024-09-18)

* fix: upgrade @types/multer from 1.4.11 to 1.4.12 (#983) ([0fa043e](https://github.com/cdimascio/express-openapi-validator/commit/0fa043e)), closes [#983](https://github.com/cdimascio/express-openapi-validator/issues/983)
* feat(path-to-regexp): path-to-regexp 8.1.0 update (#976) ([70cce65](https://github.com/cdimascio/express-openapi-validator/commit/70cce65)), closes [#976](https://github.com/cdimascio/express-openapi-validator/issues/976)



##  (2024-09-13)

* bodyParsers is deprecated so update with expess bodyParsers (#974) ([6dc3b97](https://github.com/cdimascio/express-openapi-validator/commit/6dc3b97)), closes [#974](https://github.com/cdimascio/express-openapi-validator/issues/974)
* Update README.md ([772d1dc](https://github.com/cdimascio/express-openapi-validator/commit/772d1dc))
* Update README.md ([de4219e](https://github.com/cdimascio/express-openapi-validator/commit/de4219e))
* fix: upgrade express-openapi-validator from 5.2.0 to 5.3.1 (#960) ([bd636bb](https://github.com/cdimascio/express-openapi-validator/commit/bd636bb)), closes [#960](https://github.com/cdimascio/express-openapi-validator/issues/960)
* chore(deps-dev): bump braces from 3.0.2 to 3.0.3 in /examples/9-nestjs (#964) ([148fa90](https://github.com/cdimascio/express-openapi-validator/commit/148fa90)), closes [#964](https://github.com/cdimascio/express-openapi-validator/issues/964)
* chore(deps-dev): bump braces in /examples/7-response-date-serialization (#963) ([aa3018a](https://github.com/cdimascio/express-openapi-validator/commit/aa3018a)), closes [#963](https://github.com/cdimascio/express-openapi-validator/issues/963)



##  (2024-09-06)

* fix: Dereference path parameters (#962) ([0aebe5d](https://github.com/cdimascio/express-openapi-validator/commit/0aebe5d)), closes [#962](https://github.com/cdimascio/express-openapi-validator/issues/962)
* fix: upgrade express-openapi-validator from 5.2.0 to 5.3.1 (#951) ([5b0058d](https://github.com/cdimascio/express-openapi-validator/commit/5b0058d)), closes [#951](https://github.com/cdimascio/express-openapi-validator/issues/951)
* [StepSecurity] ci: Harden GitHub Actions (#959) ([78e55be](https://github.com/cdimascio/express-openapi-validator/commit/78e55be)), closes [#959](https://github.com/cdimascio/express-openapi-validator/issues/959)
* Fix changelog breaking changes notice (#961) ([0a8dc2f](https://github.com/cdimascio/express-openapi-validator/commit/0a8dc2f)), closes [#961](https://github.com/cdimascio/express-openapi-validator/issues/961)
* update README ([7334ccd](https://github.com/cdimascio/express-openapi-validator/commit/7334ccd))
* chore(deps-dev): bump braces in /examples/5-custom-operation-resolver (#958) ([eda5612](https://github.com/cdimascio/express-openapi-validator/commit/eda5612)), closes [#958](https://github.com/cdimascio/express-openapi-validator/issues/958)
* chore(deps): bump braces in /examples/4-eov-operations-babel (#957) ([749a8c8](https://github.com/cdimascio/express-openapi-validator/commit/749a8c8)), closes [#957](https://github.com/cdimascio/express-openapi-validator/issues/957)
* chore(deps): bump webpack and @nestjs/cli in /examples/9-nestjs (#953) ([299aad6](https://github.com/cdimascio/express-openapi-validator/commit/299aad6)), closes [#953](https://github.com/cdimascio/express-openapi-validator/issues/953)



##  (2024-08-31)

* Change AJV allErrors default and support user setting (#955) ([392f1dd](https://github.com/cdimascio/express-openapi-validator/commit/392f1dd)), closes [#955](https://github.com/cdimascio/express-openapi-validator/issues/955) [#954](https://github.com/cdimascio/express-openapi-validator/issues/954)
* Update README.md ([f20b1c9](https://github.com/cdimascio/express-openapi-validator/commit/f20b1c9))
* Use lenient resolver type (#956) ([826ba62](https://github.com/cdimascio/express-openapi-validator/commit/826ba62)), closes [#956](https://github.com/cdimascio/express-openapi-validator/issues/956) [#921](https://github.com/cdimascio/express-openapi-validator/issues/921) [#952](https://github.com/cdimascio/express-openapi-validator/issues/952)


### breaking change

By default, request and response validation now stops after the first failure. Only one error will be reported even when multiple may exist. This follows best practices from AJV:
- [Security risks of trusted schemas](https://ajv.js.org/security.html#security-risks-of-trusted-schemas)
- [`allErrors` option](https://ajv.js.org/options.html#allerrors)

To report all validation errors (only recommended in development), option `allErrors` can be set in options `validateRequests` and/or `validateResponses`. For example:

```ts
app.use(
  OpenApiValidator.middleware({
    apiSpec: 'path/to/openapi.json',
    validateRequests: {
      allErrors: true,
    },
    validateResponses: {
      allErrors: true,
    },
  })
);
```


##  (2024-08-24)

* chore(deps-dev): bump @babel/traverse in /examples/9-nestjs (#948) ([edd054f](https://github.com/cdimascio/express-openapi-validator/commit/edd054f)), closes [#948](https://github.com/cdimascio/express-openapi-validator/issues/948)
* chore(deps-dev): bump braces in /examples/8-top-level-discriminator (#929) ([e3a9526](https://github.com/cdimascio/express-openapi-validator/commit/e3a9526)), closes [#929](https://github.com/cdimascio/express-openapi-validator/issues/929)
* chore(deps-dev): bump ws from 7.5.5 to 7.5.10 in /examples/9-nestjs (#930) ([9d5895b](https://github.com/cdimascio/express-openapi-validator/commit/9d5895b)), closes [#930](https://github.com/cdimascio/express-openapi-validator/issues/930)
* fix: correct security schema logic for OR verification (#946) ([2265a10](https://github.com/cdimascio/express-openapi-validator/commit/2265a10)), closes [#946](https://github.com/cdimascio/express-openapi-validator/issues/946)
* fix: upgrade @apidevtools/json-schema-ref-parser from 11.6.4 to 11.7.0 (#947) ([ea4129c](https://github.com/cdimascio/express-openapi-validator/commit/ea4129c)), closes [#947](https://github.com/cdimascio/express-openapi-validator/issues/947)
* fix: upgrade ajv from 8.15.0 to 8.17.1 (#945) ([087d8f7](https://github.com/cdimascio/express-openapi-validator/commit/087d8f7)), closes [#945](https://github.com/cdimascio/express-openapi-validator/issues/945)
* fix: upgrade express-openapi-validator from 5.1.6 to 5.2.0 (#944) ([f022d21](https://github.com/cdimascio/express-openapi-validator/commit/f022d21)), closes [#944](https://github.com/cdimascio/express-openapi-validator/issues/944)
* version 5.3.2 ([4428922](https://github.com/cdimascio/express-openapi-validator/commit/4428922))



##  (2024-08-24)

* fix: correct security schema logic for OR verification (#946) ([2265a10](https://github.com/cdimascio/express-openapi-validator/commit/2265a10)), closes [#946](https://github.com/cdimascio/express-openapi-validator/issues/946)
* fix: upgrade express-openapi-validator from 5.1.6 to 5.2.0 (#944) ([f022d21](https://github.com/cdimascio/express-openapi-validator/commit/f022d21)), closes [#944](https://github.com/cdimascio/express-openapi-validator/issues/944)



##  (2024-08-05)

* Stripped query params for req.url branch arm (#942) ([26d06c4](https://github.com/cdimascio/express-openapi-validator/commit/26d06c4)), closes [#942](https://github.com/cdimascio/express-openapi-validator/issues/942)
* Update LICENSE ([20727ff](https://github.com/cdimascio/express-openapi-validator/commit/20727ff))
* version 5.2.1 ([aace73c](https://github.com/cdimascio/express-openapi-validator/commit/aace73c))
* FIX: issue #917 (#935) ([8e66d3f](https://github.com/cdimascio/express-openapi-validator/commit/8e66d3f)), closes [#917](https://github.com/cdimascio/express-openapi-validator/issues/917) [#935](https://github.com/cdimascio/express-openapi-validator/issues/935)
* fix: upgrade @apidevtools/json-schema-ref-parser from 11.6.2 to 11.6.4 (#937) ([f148eeb](https://github.com/cdimascio/express-openapi-validator/commit/f148eeb)), closes [#937](https://github.com/cdimascio/express-openapi-validator/issues/937)
* fix: upgrade ajv from 8.14.0 to 8.15.0 (#938) ([a1ea81f](https://github.com/cdimascio/express-openapi-validator/commit/a1ea81f)), closes [#938](https://github.com/cdimascio/express-openapi-validator/issues/938)
* fix: upgrade express-openapi-validator from 5.1.6 to 5.2.0 (#936) ([2d75db4](https://github.com/cdimascio/express-openapi-validator/commit/2d75db4)), closes [#936](https://github.com/cdimascio/express-openapi-validator/issues/936)
* chore(deps-dev): bump braces from 3.0.2 to 3.0.3 (#928) ([093bd3c](https://github.com/cdimascio/express-openapi-validator/commit/093bd3c)), closes [#928](https://github.com/cdimascio/express-openapi-validator/issues/928)



##  (2024-06-02)

* Add `express` as peer dependency (#907) ([4e8bc84](https://github.com/cdimascio/express-openapi-validator/commit/4e8bc84)), closes [#907](https://github.com/cdimascio/express-openapi-validator/issues/907)
* Add multipart fix when does not exist any body (#905) ([5c98d17](https://github.com/cdimascio/express-openapi-validator/commit/5c98d17)), closes [#905](https://github.com/cdimascio/express-openapi-validator/issues/905)
* add reponse serializer tests for arrays ([bbbd160](https://github.com/cdimascio/express-openapi-validator/commit/bbbd160))
* pass coerceTypes through (#809) ([8f7c678](https://github.com/cdimascio/express-openapi-validator/commit/8f7c678)), closes [#809](https://github.com/cdimascio/express-openapi-validator/issues/809)
* Support async operation handler resolver (#921) ([a4a7175](https://github.com/cdimascio/express-openapi-validator/commit/a4a7175)), closes [#921](https://github.com/cdimascio/express-openapi-validator/issues/921)
* upgrade ajv ([a708132](https://github.com/cdimascio/express-openapi-validator/commit/a708132))
* upgrade example 3 ([43cccc8](https://github.com/cdimascio/express-openapi-validator/commit/43cccc8))
* upgrade example 4 ([255f20f](https://github.com/cdimascio/express-openapi-validator/commit/255f20f))
* v5.2.0 ([42cb3ab](https://github.com/cdimascio/express-openapi-validator/commit/42cb3ab))
* chore: apiSpec may be const literal (#854) ([e35a07c](https://github.com/cdimascio/express-openapi-validator/commit/e35a07c)), closes [#854](https://github.com/cdimascio/express-openapi-validator/issues/854)
* chore(dependencies): bump @apidevtools/json-schema-ref-parser to 11.6.2 to prevent vulnerability (#9 ([61ff0cf](https://github.com/cdimascio/express-openapi-validator/commit/61ff0cf)), closes [#918](https://github.com/cdimascio/express-openapi-validator/issues/918)
* chore(deps-dev): bump @babel/traverse (#924) ([5a04ea9](https://github.com/cdimascio/express-openapi-validator/commit/5a04ea9)), closes [#924](https://github.com/cdimascio/express-openapi-validator/issues/924)
* chore(deps): bump axios, @nestjs/common, @nestjs/core, @nestjs/platform-express and @nestjs/testing  ([b77150f](https://github.com/cdimascio/express-openapi-validator/commit/b77150f)), closes [#925](https://github.com/cdimascio/express-openapi-validator/issues/925)
* chore(deps): bump webpack and @nestjs/cli in /examples/9-nestjs (#831) ([c0c5f4c](https://github.com/cdimascio/express-openapi-validator/commit/c0c5f4c)), closes [#831](https://github.com/cdimascio/express-openapi-validator/issues/831)
* fix: examples/4-eov-operations-babel/package.json & examples/4-eov-operations-babel/package-lock.jso ([87d173b](https://github.com/cdimascio/express-openapi-validator/commit/87d173b)), closes [#911](https://github.com/cdimascio/express-openapi-validator/issues/911)
* fix: package.json & package-lock.json to reduce vulnerabilities (#920) ([898ceb7](https://github.com/cdimascio/express-openapi-validator/commit/898ceb7)), closes [#920](https://github.com/cdimascio/express-openapi-validator/issues/920)
* fix: upgrade @types/multer from 1.4.7 to 1.4.11 (#897) ([a7d67e7](https://github.com/cdimascio/express-openapi-validator/commit/a7d67e7)), closes [#897](https://github.com/cdimascio/express-openapi-validator/issues/897)
* fix: upgrade path-to-regexp from 6.2.0 to 6.2.2 (#914) ([bce2d6a](https://github.com/cdimascio/express-openapi-validator/commit/bce2d6a)), closes [#914](https://github.com/cdimascio/express-openapi-validator/issues/914)



## <small>5.1.6 (2024-02-11)</small>

* Fixes for 881 - multiple specs w/validateRequests fail (#903) ([766806b](https://github.com/cdimascio/express-openapi-validator/commit/766806b)), closes [#903](https://github.com/cdimascio/express-openapi-validator/issues/903)



## <small>5.1.5 (2024-02-10)</small>

* fixes write-only tests ([8c53e58](https://github.com/cdimascio/express-openapi-validator/commit/8c53e58))
* Support writeOnly + required combination #149 (#756) ([4f16ed2](https://github.com/cdimascio/express-openapi-validator/commit/4f16ed2)), closes [#149](https://github.com/cdimascio/express-openapi-validator/issues/149) [#756](https://github.com/cdimascio/express-openapi-validator/issues/756)
* v5.1.5 ([708f2f5](https://github.com/cdimascio/express-openapi-validator/commit/708f2f5))



## <small>5.1.4 (2024-02-09)</small>

* add cookies to examples 1 and 2 (#891) ([2c95d5b](https://github.com/cdimascio/express-openapi-validator/commit/2c95d5b)), closes [#891](https://github.com/cdimascio/express-openapi-validator/issues/891)
* Direct example broken link to the guide ([00a9c8f](https://github.com/cdimascio/express-openapi-validator/commit/00a9c8f))
* fixes badging for build and test ([631fb7b](https://github.com/cdimascio/express-openapi-validator/commit/631fb7b))
* npm audit fix (#892) ([2977c0a](https://github.com/cdimascio/express-openapi-validator/commit/2977c0a)), closes [#892](https://github.com/cdimascio/express-openapi-validator/issues/892)
* Remove read only and write only fields (#895) ([97617fd](https://github.com/cdimascio/express-openapi-validator/commit/97617fd)), closes [#895](https://github.com/cdimascio/express-openapi-validator/issues/895) [#627](https://github.com/cdimascio/express-openapi-validator/issues/627)
* removes lodash.uniq and lodash.zipobject dependencies (#893) ([1206802](https://github.com/cdimascio/express-openapi-validator/commit/1206802)), closes [#893](https://github.com/cdimascio/express-openapi-validator/issues/893)
* Update CONTRIBUTING.md ([6d67169](https://github.com/cdimascio/express-openapi-validator/commit/6d67169))
* Update README.md ([dffda28](https://github.com/cdimascio/express-openapi-validator/commit/dffda28))
* Update README.md ([bdd0d79](https://github.com/cdimascio/express-openapi-validator/commit/bdd0d79))
* Update README.md (#896) ([bb66916](https://github.com/cdimascio/express-openapi-validator/commit/bb66916)), closes [#896](https://github.com/cdimascio/express-openapi-validator/issues/896)
* v5.1.4 ([b3d7483](https://github.com/cdimascio/express-openapi-validator/commit/b3d7483))
* v5.1.4 ([509fa22](https://github.com/cdimascio/express-openapi-validator/commit/509fa22))
* fix: #887 allow multiple params with wildcard (#898) ([2d33d0a](https://github.com/cdimascio/express-openapi-validator/commit/2d33d0a)), closes [#887](https://github.com/cdimascio/express-openapi-validator/issues/887) [#898](https://github.com/cdimascio/express-openapi-validator/issues/898) [#1](https://github.com/cdimascio/express-openapi-validator/issues/1)
* docs: fix doc typo in README.md (#885) ([8a81bf8](https://github.com/cdimascio/express-openapi-validator/commit/8a81bf8)), closes [#885](https://github.com/cdimascio/express-openapi-validator/issues/885)



## <small>5.1.3 (2024-01-27)</small>

* CLS Context is lost after using multer middleware (#695) ([40716fb](https://github.com/cdimascio/express-openapi-validator/commit/40716fb)), closes [#695](https://github.com/cdimascio/express-openapi-validator/issues/695)
* remove examples from schema (#890) ([0ad49ec](https://github.com/cdimascio/express-openapi-validator/commit/0ad49ec)), closes [#890](https://github.com/cdimascio/express-openapi-validator/issues/890)
* v5.1.3 ([f806690](https://github.com/cdimascio/express-openapi-validator/commit/f806690))
* v5.1.3 ([e567701](https://github.com/cdimascio/express-openapi-validator/commit/e567701))



## <small>5.1.2 (2023-12-04)</small>

* Normalize request body ContentTypes (#863) ([0099b0d](https://github.com/cdimascio/express-openapi-validator/commit/0099b0d)), closes [#863](https://github.com/cdimascio/express-openapi-validator/issues/863)
* Safer handling of multipart nested JSON body props (#878) ([807e09c](https://github.com/cdimascio/express-openapi-validator/commit/807e09c)), closes [#878](https://github.com/cdimascio/express-openapi-validator/issues/878)
* v5.1.1 ([4b0c989](https://github.com/cdimascio/express-openapi-validator/commit/4b0c989))



## <small>5.1.1 (2023-11-21)</small>

* Pass-through HttpError caught in multipart handler (#867) ([240c876](https://github.com/cdimascio/express-openapi-validator/commit/240c876)), closes [#867](https://github.com/cdimascio/express-openapi-validator/issues/867)
* v5.1.0 ([a9a3b0b](https://github.com/cdimascio/express-openapi-validator/commit/a9a3b0b))
* v5.1.1 ([a4e62ac](https://github.com/cdimascio/express-openapi-validator/commit/a4e62ac))



## 5.1.0 (2023-11-12)

* Allow optional use of `req.url` (#857) ([f732379](https://github.com/cdimascio/express-openapi-validator/commit/f732379)), closes [#857](https://github.com/cdimascio/express-openapi-validator/issues/857)
* Reorder upload and security middlewares (#866) ([95543d6](https://github.com/cdimascio/express-openapi-validator/commit/95543d6)), closes [#866](https://github.com/cdimascio/express-openapi-validator/issues/866) [#865](https://github.com/cdimascio/express-openapi-validator/issues/865)
* Update build and packaging scripts (#872) ([dd4027f](https://github.com/cdimascio/express-openapi-validator/commit/dd4027f)), closes [#872](https://github.com/cdimascio/express-openapi-validator/issues/872)
* update version locks ([bb8d6b8](https://github.com/cdimascio/express-openapi-validator/commit/bb8d6b8))
* v5.1.0 ([839f859](https://github.com/cdimascio/express-openapi-validator/commit/839f859))



## <small>5.0.5 (2023-08-23)</small>

* #841 return error thrown in serDes deserializer (#842) ([d029401](https://github.com/cdimascio/express-openapi-validator/commit/d029401)), closes [#841](https://github.com/cdimascio/express-openapi-validator/issues/841) [#842](https://github.com/cdimascio/express-openapi-validator/issues/842)
* fix documentation links ([01950b7](https://github.com/cdimascio/express-openapi-validator/commit/01950b7))
* fix example schema removal and upgrade patch version ([495dabd](https://github.com/cdimascio/express-openapi-validator/commit/495dabd))
* fixing default export function issue (#846) ([268d38a](https://github.com/cdimascio/express-openapi-validator/commit/268d38a)), closes [#846](https://github.com/cdimascio/express-openapi-validator/issues/846)
* Remove body-parser deps in example (#845) ([c73b7c1](https://github.com/cdimascio/express-openapi-validator/commit/c73b7c1)), closes [#845](https://github.com/cdimascio/express-openapi-validator/issues/845)
* Remove examples from apiDoc when validating requests (#774) ([950d429](https://github.com/cdimascio/express-openapi-validator/commit/950d429)), closes [#774](https://github.com/cdimascio/express-openapi-validator/issues/774)
* Resolve "reference resolves to more than one schema" errors when AJV processes OpenAPI document and  ([9d215be](https://github.com/cdimascio/express-openapi-validator/commit/9d215be)), closes [#853](https://github.com/cdimascio/express-openapi-validator/issues/853)
* v5.0.5 change history ([b5cc33a](https://github.com/cdimascio/express-openapi-validator/commit/b5cc33a))



## <small>5.0.4 (2023-04-30)</small>

* Switch json-schema-ref-parser to non-deprecated package (#829) ([f5bbce9](https://github.com/cdimascio/express-openapi-validator/commit/f5bbce9)), closes [#829](https://github.com/cdimascio/express-openapi-validator/issues/829)
* v5.0.4 ([9b89c79](https://github.com/cdimascio/express-openapi-validator/commit/9b89c79))
* fix: Deserialize custom types with inline schemas (#823) ([d53621d](https://github.com/cdimascio/express-openapi-validator/commit/d53621d)), closes [#823](https://github.com/cdimascio/express-openapi-validator/issues/823)



## <small>5.0.3 (2023-03-04)</small>

* FIx serialization/deserialization in additionalProperties (#822) ([a9067b8](https://github.com/cdimascio/express-openapi-validator/commit/a9067b8)), closes [#822](https://github.com/cdimascio/express-openapi-validator/issues/822)
* Rename field `error_code` to `errorCode` in `ValidationErrorItem` (#819) ([1a1b2cc](https://github.com/cdimascio/express-openapi-validator/commit/1a1b2cc)), closes [#819](https://github.com/cdimascio/express-openapi-validator/issues/819)
* v5.0.3 ([6e93a96](https://github.com/cdimascio/express-openapi-validator/commit/6e93a96))
* chore(deps): bump cookiejar from 2.1.2 to 2.1.4 in /examples/9-nestjs (#805) ([07d9879](https://github.com/cdimascio/express-openapi-validator/commit/07d9879)), closes [#805](https://github.com/cdimascio/express-openapi-validator/issues/805)
* chore(deps): bump cookiejar from 2.1.3 to 2.1.4 (#806) ([0da34f8](https://github.com/cdimascio/express-openapi-validator/commit/0da34f8)), closes [#806](https://github.com/cdimascio/express-openapi-validator/issues/806)
* chore(deps): bump http-cache-semantics (#811) ([7a779f6](https://github.com/cdimascio/express-openapi-validator/commit/7a779f6)), closes [#811](https://github.com/cdimascio/express-openapi-validator/issues/811)
* chore(deps): bump http-cache-semantics (#813) ([336683d](https://github.com/cdimascio/express-openapi-validator/commit/336683d)), closes [#813](https://github.com/cdimascio/express-openapi-validator/issues/813)
* chore(deps): bump http-cache-semantics (#814) ([3721092](https://github.com/cdimascio/express-openapi-validator/commit/3721092)), closes [#814](https://github.com/cdimascio/express-openapi-validator/issues/814)
* chore(deps): bump http-cache-semantics (#816) ([466e337](https://github.com/cdimascio/express-openapi-validator/commit/466e337)), closes [#816](https://github.com/cdimascio/express-openapi-validator/issues/816)
* chore(deps): bump http-cache-semantics (#817) ([582b395](https://github.com/cdimascio/express-openapi-validator/commit/582b395)), closes [#817](https://github.com/cdimascio/express-openapi-validator/issues/817)
* chore(deps): bump http-cache-semantics in /examples/1-standard (#810) ([e6ef9d3](https://github.com/cdimascio/express-openapi-validator/commit/e6ef9d3)), closes [#810](https://github.com/cdimascio/express-openapi-validator/issues/810)
* chore(deps): bump http-cache-semantics in /examples/3-eov-operations (#812) ([fd04b5e](https://github.com/cdimascio/express-openapi-validator/commit/fd04b5e)), closes [#812](https://github.com/cdimascio/express-openapi-validator/issues/812)
* chore(deps): bump http-cache-semantics in /examples/6-multi-file-spec (#815) ([b2704b0](https://github.com/cdimascio/express-openapi-validator/commit/b2704b0)), closes [#815](https://github.com/cdimascio/express-openapi-validator/issues/815)
* chore(deps): bump json5 from 1.0.1 to 1.0.2 in /examples/9-nestjs (#801) ([30defdc](https://github.com/cdimascio/express-openapi-validator/commit/30defdc)), closes [#801](https://github.com/cdimascio/express-openapi-validator/issues/801)
* chore(deps): bump json5 in /examples/4-eov-operations-babel (#799) ([a100192](https://github.com/cdimascio/express-openapi-validator/commit/a100192)), closes [#799](https://github.com/cdimascio/express-openapi-validator/issues/799)
* fix: upgrade ajv from 8.11.0 to 8.11.2 (#797) ([e774d4b](https://github.com/cdimascio/express-openapi-validator/commit/e774d4b)), closes [#797](https://github.com/cdimascio/express-openapi-validator/issues/797)
* fix: upgrade body-parser from 1.19.0 to 1.20.1 (#798) ([87a2000](https://github.com/cdimascio/express-openapi-validator/commit/87a2000)), closes [#798](https://github.com/cdimascio/express-openapi-validator/issues/798)
* fix: upgrade content-type from 1.0.4 to 1.0.5 (#818) ([541d5f9](https://github.com/cdimascio/express-openapi-validator/commit/541d5f9)), closes [#818](https://github.com/cdimascio/express-openapi-validator/issues/818)



## <small>5.0.2 (2023-02-11)</small>

* v5.0.2 ([3b0e70c](https://github.com/cdimascio/express-openapi-validator/commit/3b0e70c))
* v5.0.2 ([24ad64f](https://github.com/cdimascio/express-openapi-validator/commit/24ad64f))
* fix: objects in form-data (#730) ([e5cb5d6](https://github.com/cdimascio/express-openapi-validator/commit/e5cb5d6)), closes [#730](https://github.com/cdimascio/express-openapi-validator/issues/730)



## <small>5.0.1 (2023-01-09)</small>

* enhance SchemaObject type (#697) ([ca43431](https://github.com/cdimascio/express-openapi-validator/commit/ca43431)), closes [#697](https://github.com/cdimascio/express-openapi-validator/issues/697)
* implement github actions workflow (#793) ([d415425](https://github.com/cdimascio/express-openapi-validator/commit/d415425)), closes [#793](https://github.com/cdimascio/express-openapi-validator/issues/793)
* Update README.md ([33da583](https://github.com/cdimascio/express-openapi-validator/commit/33da583))
* Update README.md ([ccd981a](https://github.com/cdimascio/express-openapi-validator/commit/ccd981a))
* v5.0.1 ([de0708b](https://github.com/cdimascio/express-openapi-validator/commit/de0708b))
* chore(deps): bump ansi-regex from 3.0.0 to 3.0.1 in /examples/9-nestjs (#738) ([60afead](https://github.com/cdimascio/express-openapi-validator/commit/60afead)), closes [#738](https://github.com/cdimascio/express-openapi-validator/issues/738)
* chore(deps): bump minimatch from 3.0.4 to 3.1.2 in /examples/1-standard (#764) ([0d04305](https://github.com/cdimascio/express-openapi-validator/commit/0d04305)), closes [#764](https://github.com/cdimascio/express-openapi-validator/issues/764)
* chore(deps): bump minimatch from 3.0.4 to 3.1.2 in /examples/9-nestjs (#760) ([c1cf0d9](https://github.com/cdimascio/express-openapi-validator/commit/c1cf0d9)), closes [#760](https://github.com/cdimascio/express-openapi-validator/issues/760)
* chore(deps): bump minimatch in /examples/2-standard-multiple-api-specs (#763) ([fe5e95e](https://github.com/cdimascio/express-openapi-validator/commit/fe5e95e)), closes [#763](https://github.com/cdimascio/express-openapi-validator/issues/763)
* chore(deps): bump minimatch in /examples/3-eov-operations (#766) ([3285f3a](https://github.com/cdimascio/express-openapi-validator/commit/3285f3a)), closes [#766](https://github.com/cdimascio/express-openapi-validator/issues/766)
* chore(deps): bump minimatch in /examples/4-eov-operations-babel (#768) ([5bcc81b](https://github.com/cdimascio/express-openapi-validator/commit/5bcc81b)), closes [#768](https://github.com/cdimascio/express-openapi-validator/issues/768)
* chore(deps): bump minimatch in /examples/5-custom-operation-resolver (#765) ([b5b03b3](https://github.com/cdimascio/express-openapi-validator/commit/b5b03b3)), closes [#765](https://github.com/cdimascio/express-openapi-validator/issues/765)
* chore(deps): bump minimatch in /examples/6-multi-file-spec (#767) ([e8f54e8](https://github.com/cdimascio/express-openapi-validator/commit/e8f54e8)), closes [#767](https://github.com/cdimascio/express-openapi-validator/issues/767)
* chore(deps): bump minimatch in /examples/7-response-date-serialization (#759) ([9b9433e](https://github.com/cdimascio/express-openapi-validator/commit/9b9433e)), closes [#759](https://github.com/cdimascio/express-openapi-validator/issues/759)
* chore(deps): bump minimatch in /examples/8-top-level-discriminator (#761) ([46afe5c](https://github.com/cdimascio/express-openapi-validator/commit/46afe5c)), closes [#761](https://github.com/cdimascio/express-openapi-validator/issues/761)
* chore(deps): bump minimist and @nestjs/cli in /examples/9-nestjs (#769) ([8d31f9a](https://github.com/cdimascio/express-openapi-validator/commit/8d31f9a)), closes [#769](https://github.com/cdimascio/express-openapi-validator/issues/769)
* chore(deps): bump terser from 5.7.2 to 5.14.2 in /examples/9-nestjs (#750) ([a83ff9d](https://github.com/cdimascio/express-openapi-validator/commit/a83ff9d)), closes [#750](https://github.com/cdimascio/express-openapi-validator/issues/750)
* fix: upgrade body-parser from 1.19.0 to 1.19.1 (#689) ([40736f8](https://github.com/cdimascio/express-openapi-validator/commit/40736f8)), closes [#689](https://github.com/cdimascio/express-openapi-validator/issues/689)
* fix: upgrade body-parser from 1.19.0 to 1.19.1 (#690) ([9038edc](https://github.com/cdimascio/express-openapi-validator/commit/9038edc)), closes [#690](https://github.com/cdimascio/express-openapi-validator/issues/690)
* fix: upgrade body-parser from 1.19.0 to 1.19.1 (#691) ([e64a91c](https://github.com/cdimascio/express-openapi-validator/commit/e64a91c)), closes [#691](https://github.com/cdimascio/express-openapi-validator/issues/691)



## 5.0.0 (2022-11-19)

* Fix #699 serdes missed on items in a collection, with tests. (#704) ([77bc4ae](https://github.com/cdimascio/express-openapi-validator/commit/77bc4ae)), closes [#699](https://github.com/cdimascio/express-openapi-validator/issues/699) [#704](https://github.com/cdimascio/express-openapi-validator/issues/704)
* fixed router parameters (#762) ([2bbed6f](https://github.com/cdimascio/express-openapi-validator/commit/2bbed6f)), closes [#762](https://github.com/cdimascio/express-openapi-validator/issues/762)
* v5.0.0 with ajv8 ([1d1d71b](https://github.com/cdimascio/express-openapi-validator/commit/1d1d71b))



## <small>4.13.8 (2022-05-30)</small>

* Bump AJV to v8 (#713) ([2b27332](https://github.com/cdimascio/express-openapi-validator/commit/2b27332)), closes [#713](https://github.com/cdimascio/express-openapi-validator/issues/713)
* Bump multer to version that removes dicer as sub-dependency (#739) ([6501a62](https://github.com/cdimascio/express-openapi-validator/commit/6501a62)), closes [#739](https://github.com/cdimascio/express-openapi-validator/issues/739)
* update ansi-regex ([6448f45](https://github.com/cdimascio/express-openapi-validator/commit/6448f45))
* Update README.md ([c954b4b](https://github.com/cdimascio/express-openapi-validator/commit/c954b4b))
* v4.14.0-beta.1 ([369a4a6](https://github.com/cdimascio/express-openapi-validator/commit/369a4a6))
* v4.14.0-beta.2 ([1706538](https://github.com/cdimascio/express-openapi-validator/commit/1706538))
* chore(deps): bump ansi-regex in /examples/2-standard-multiple-api-specs (#727) ([3e803b5](https://github.com/cdimascio/express-openapi-validator/commit/3e803b5)), closes [#727](https://github.com/cdimascio/express-openapi-validator/issues/727)
* chore(deps): bump ansi-regex in /examples/3-eov-operations (#726) ([aba3cd0](https://github.com/cdimascio/express-openapi-validator/commit/aba3cd0)), closes [#726](https://github.com/cdimascio/express-openapi-validator/issues/726)
* chore(deps): bump ansi-regex in /examples/5-custom-operation-resolver (#725) ([2bf250e](https://github.com/cdimascio/express-openapi-validator/commit/2bf250e)), closes [#725](https://github.com/cdimascio/express-openapi-validator/issues/725)
* chore(deps): bump ansi-regex in /examples/6-multi-file-spec (#723) ([e29c1eb](https://github.com/cdimascio/express-openapi-validator/commit/e29c1eb)), closes [#723](https://github.com/cdimascio/express-openapi-validator/issues/723)
* chore(deps): bump ansi-regex in /examples/7-response-date-serialization (#722) ([acdae50](https://github.com/cdimascio/express-openapi-validator/commit/acdae50)), closes [#722](https://github.com/cdimascio/express-openapi-validator/issues/722)
* chore(deps): bump ansi-regex in /examples/8-top-level-discriminator (#719) ([45059a6](https://github.com/cdimascio/express-openapi-validator/commit/45059a6)), closes [#719](https://github.com/cdimascio/express-openapi-validator/issues/719)
* chore(deps): bump follow-redirects in /examples/9-nestjs (#705) ([15e91aa](https://github.com/cdimascio/express-openapi-validator/commit/15e91aa)), closes [#705](https://github.com/cdimascio/express-openapi-validator/issues/705)
* chore(deps): bump minimist from 1.2.5 to 1.2.6 in /examples/1-standard (#714) ([1eecf40](https://github.com/cdimascio/express-openapi-validator/commit/1eecf40)), closes [#714](https://github.com/cdimascio/express-openapi-validator/issues/714)
* chore(deps): bump minimist in /examples/2-standard-multiple-api-specs (#716) ([6f6ea71](https://github.com/cdimascio/express-openapi-validator/commit/6f6ea71)), closes [#716](https://github.com/cdimascio/express-openapi-validator/issues/716)
* chore(deps): bump minimist in /examples/3-eov-operations (#715) ([3f6cb37](https://github.com/cdimascio/express-openapi-validator/commit/3f6cb37)), closes [#715](https://github.com/cdimascio/express-openapi-validator/issues/715)
* chore(deps): bump minimist in /examples/4-eov-operations-babel (#717) ([6b90f35](https://github.com/cdimascio/express-openapi-validator/commit/6b90f35)), closes [#717](https://github.com/cdimascio/express-openapi-validator/issues/717)
* chore(deps): bump minimist in /examples/5-custom-operation-resolver (#718) ([acc3f33](https://github.com/cdimascio/express-openapi-validator/commit/acc3f33)), closes [#718](https://github.com/cdimascio/express-openapi-validator/issues/718)
* chore(deps): bump minimist in /examples/6-multi-file-spec (#724) ([15814ba](https://github.com/cdimascio/express-openapi-validator/commit/15814ba)), closes [#724](https://github.com/cdimascio/express-openapi-validator/issues/724)
* chore(deps): bump minimist in /examples/7-response-date-serialization (#721) ([ff63618](https://github.com/cdimascio/express-openapi-validator/commit/ff63618)), closes [#721](https://github.com/cdimascio/express-openapi-validator/issues/721)
* chore(deps): bump minimist in /examples/8-top-level-discriminator (#720) ([a23a09f](https://github.com/cdimascio/express-openapi-validator/commit/a23a09f)), closes [#720](https://github.com/cdimascio/express-openapi-validator/issues/720)
* chore(deps): bump node-fetch from 2.6.1 to 2.6.7 in /examples/9-nestjs (#711) ([87bb6df](https://github.com/cdimascio/express-openapi-validator/commit/87bb6df)), closes [#711](https://github.com/cdimascio/express-openapi-validator/issues/711)



## <small>4.13.7 (2022-03-27)</small>

* migrate README to wiki ([4887ba5](https://github.com/cdimascio/express-openapi-validator/commit/4887ba5))
* Update README ([13b26d6](https://github.com/cdimascio/express-openapi-validator/commit/13b26d6))



