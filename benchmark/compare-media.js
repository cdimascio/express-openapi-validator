// Compare each candidate to the first compiled build. No timing thresholds.
const { loadParser } = require('./media-parser');
const dirs = process.argv.slice(2);
if (dirs.length < 2)
  throw new Error(
    'Pass a baseline dist directory and at least one candidate dist directory',
  );
const builds = dirs.map(loadParser);
const original = [
  'application/json',
  'application/json; version=2',
  'application/json; charset=utf-8',
  'application/xml',
  'image/png',
  'multipart/form-data',
  'application/*',
  'image/*',
  '*/*',
  'APPLICATION/JSON',
  'multipart/form-data; boundary=abc',
  'application/vnd.v1+json',
  'text/plain',
];

function select(parse, ct) {
  try {
    return JSON.stringify(parse(ct));
  } catch (error) {
    if (error.status !== 415) throw error;
    return '415 ' + error.message;
  }
}

function check(types, extras, reverse) {
  const inputs = [
    undefined,
    '',
    'not_provided',
    ...types.flatMap((t) =>
      [
        '',
        '; charset=UTF-8',
        '; version=2',
        '; version=2; charset=UTF-8',
        '; profile=abc',
        '; boundary=def',
        ...extras,
      ].map((p) => t + p),
    ),
  ];
  if (reverse) inputs.push(...inputs.slice().reverse());

  let comparisons = 0;
  for (const [i, first] of types.entries()) {
    for (const [j, second] of types.entries()) {
      for (const required of [undefined, false, true]) {
        // Distinct markers expose which declaration won, even on alias collisions.
        const keys = [first, second, types[(i + j) % types.length]];
        const content = Object.fromEntries(
          keys.map((key, id) => [key, { schema: { title: String(id) } }]),
        );
        const parsers = builds.map((build) =>
          build.bind({ requestBody: { required, content } }),
        );
        for (const header of inputs) {
          const expected = select(parsers[0], builds[0].contentType(header));
          for (let k = 1; k < builds.length; k++) {
            const actual = select(parsers[k], builds[k].contentType(header));
            if (actual !== expected)
              throw new Error(
                'Media selection mismatch ' +
                  JSON.stringify({
                    candidate: dirs[k],
                    keys,
                    required,
                    header,
                    expected,
                    actual,
                  }),
              );
          }
          comparisons++;
        }
      }
    }
  }
  console.log(comparisons, 'cases per candidate matched', dirs[0]);
}
check(original, [], false);
check(
  [
    ...original,
    'application/json; version=2; charset=utf-8',
    'application/json; charset=UTF-8; profile=abc',
    'application/json; profile=abc',
    'APPLICATION/*',
    'multipart/form-data; charset=utf-8',
    'application/json; charset=iso-8859-1',
  ],
  [
    '; charset=iso-8859-1',
    '; profile=abc; boundary=abc',
    '; profile=abc; charset=utf-8',
  ],
  true,
);

check(
  [
    'application/*',
    '*/*',
    'text/*',
    'image/*',
    'APPLICATION/*',
    'application/json',
    'application/json; charset=utf-8',
    'application/json; profile=abc',
    'application/',
    'application',
    'applicationx/foo',
    'image/png',
    'application/vnd.t+json',
    'application//',
    'text/plain',
    'image/*; charset=utf-8',
  ],
  ['; profile=abc; charset=utf-8', '; boundary=123; charset=utf-8'],
  true,
);
