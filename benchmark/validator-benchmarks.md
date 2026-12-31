# Comparing validator revisions

Use these scripts to check request media selection, time warm validation and measure retained heap. They target compiled builds so you can compare older releases and experimental branches with the same harness. No additional packages are required.

## Quick start

Run from the repository root after installing development dependencies.

```sh
npm run compile
node benchmark/validator-time.js ./dist
node benchmark/validator-time.js --parser ./dist
node benchmark/validator-cache.js ./dist
```

To compare two commits without switching branches, export both into a temporary directory and share the current dependencies. Use commits whose sources are compatible with those dependencies. Replace either revision with another local Git ref as needed.

```sh
scratch=$(mktemp -d)
ln -s "$PWD/node_modules" "$scratch/node_modules"
build_validator_revision() {
  mkdir "$scratch/$1"
  git archive "$2" src typings tsconfig.json | tar -xf - -C "$scratch/$1"
  (cd "$scratch/$1" && ../node_modules/.bin/tsc)
}
build_validator_revision before 05943697
build_validator_revision after HEAD
before="$scratch/before/dist"
after="$scratch/after/dist"
node benchmark/compare-media.js "$before" "$after"
node benchmark/validator-time.js "$before" "$after"
node benchmark/validator-time.js --parser "$before" "$after"
node benchmark/validator-cache.js "$before" "$after"
```

The benchmark branch itself only changes tooling. For a pending PR, use its local branch or fetched commit instead of HEAD. Pass more compiled directories to compare additional builds. Record the revisions, Node and dependency versions, and machine details alongside results. Run timings on an otherwise idle machine.

## Reading the output

- **Media equivalence.** The first build is the baseline. The script compares selected schema markers and 415 errors for 619,167 cases per candidate. It varies declaration order, UTF-8 aliases, profiles, versions, boundaries, missing headers, wildcard precedence and optional bodies. The first difference terminates the run with the inputs and outcomes. This tests the parser directly. It cannot establish end-to-end validation correctness.
- **Request timing.** Each workload uses a fresh OpenAPI 3.1 validator. The timer includes creation of a synthetic request, header parsing, parameter handling and validation of a small object. It excludes HTTP, body decoding, application handlers and response validation. The first pass through 250 profiles includes lazy compilation on an initialized validator. The entry count shows how many handlers it retained.
- **Parser timing.** Use `--parser` to measure selection with headers parsed outside the timed loop. This excludes header parsing and Ajv. There is no handler count in this mode.
- **Timing method.** The scripts use elapsed time from `performance.now()`. Each build runs in five fresh processes, rotating order across rounds. Each scenario warms up for four batches and measures nine batches of 10,000 calls (`content-parameters.js`: a 200 ms warm-up and nine batches of about 20 ms). The table shows the median of process medians in microseconds per call. Pass `--json` to either timing mode to emit raw batch timings, first-pass durations and runtime metadata to stdout.
- **Content parameters.** Run `node benchmark/content-parameters.js` with one or more compiled directories to time an optional JSON `content` header, sent and omitted. One schema has 10 levels of shared `anyOf` references. `rejected` means the build answered 400.
- **Retained heap.** The heap script uses five fresh processes per build and enables garbage collection in each child. It warms up with 10 profiles, collects, increases to 250 profiles, then collects again with both validator caches live. It reports the median incremental heap change and cache counts. This excludes initial allocation and is sensitive to GC noise. Tiny or negative changes can occur. It does not measure total process memory.

The default declaration is application/json. `charset` and `compact` exercise spaced lowercase and compact uppercase UTF-8 headers. `alternate` switches between plain JSON and the charset form. `cycleN` rotates N profiles. `wildcard` and `wildProfile` use application/*, and `global` uses */*. `wildMixed` alternates JSON, XML and ZIP against several competing declarations. Names ending in 50 put 49 unrelated declarations first.

The adapter in [media-parser.js](media-parser.js) handles the three-argument parser in 5.7.2 and the two-argument parser in #1291. Update the adapter and cache counters if internal APIs change. Avoid machine-specific pass/fail thresholds.
