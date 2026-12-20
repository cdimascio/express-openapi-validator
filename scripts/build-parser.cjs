// Keep the ESM-only parser internal to the CommonJS build. Its dependencies
// stay external so consumers can update them independently.
const fs = require('node:fs');
const esbuild = require('esbuild');

esbuild.buildSync({
  entryPoints: [require.resolve('@apidevtools/json-schema-ref-parser')],
  outfile: 'dist/framework/ref-parser.js',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  packages: 'external',
  banner: {
    js: '/*!\n' + fs.readFileSync(require.resolve('@apidevtools/json-schema-ref-parser/LICENSE'), 'utf8') + '\n*/',
  },
});
