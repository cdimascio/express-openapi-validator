// Keep the ESM-only parser internal to the CommonJS build. Its dependencies
// stay external so consumers can update them independently.
const fs = require('node:fs');
const esbuild = require('esbuild');

const parser = '@apidevtools/json-schema-ref-parser';
const license = fs.readFileSync(require.resolve(parser + '/LICENSE'), 'utf8');

esbuild.buildSync({
  entryPoints: [require.resolve(parser)],
  outfile: 'dist/framework/ref-parser.js',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  packages: 'external',
  banner: { js: `/*!\n${license}\n*/` },
});
