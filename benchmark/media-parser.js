// Adapt the internal parser APIs before and after #1291. Load ContentType
// from the same build as the parser so normalization changes are observable.
const path = require('node:path');

function loadParser(dist) {
  const { BodySchemaParser } = require(
    path.resolve(dist, 'middlewares/parsers/body.parse'),
  );
  const { ContentType } = require(path.resolve(dist, 'middlewares/util'));
  const arity = BodySchemaParser.prototype.parse.length;
  if (arity !== 2 && arity !== 3)
    throw new Error('Unsupported BodySchemaParser API in ' + dist);
  return {
    contentType: (header) =>
      ContentType.from({ headers: { 'content-type': header } }),
    bind(operation) {
      if (arity === 3) {
        const parser = new BodySchemaParser();
        return (ct) => parser.parse('/items', operation, ct);
      }
      const parser = new BodySchemaParser(operation);
      return (ct) => parser.parse('/items', ct).schema;
    },
  };
}

module.exports = { loadParser };
