import { expect } from 'chai';
import { describe, it } from 'mocha';
import { RequestParameterMutator } from '../src/middlewares/parsers/req.parameter.mutator';
import Ajv from 'ajv';
import { OpenAPIV3 } from '../src/framework/types';

type DocumentV3 = OpenAPIV3.DocumentV3;
type ParameterObject = OpenAPIV3.ParameterObject;

describe('RequestParameterMutator - handleBracketNotationQueryFields', () => {
  const ajv = new Ajv();
  const mockApiDoc: DocumentV3 = {
    openapi: '3.0.0',
    info: { title: 'Test', version: '1.0.0' },
    paths: {},
  };

  const testValidationSchema = {
    body: {},
    query: {
      type: 'object',
      properties: {
        'filter[name]': { type: 'string' },
        user: { type: 'object' },
        'user[name]': { type: 'string' },
        'user[age]': { type: 'string' },
        simple: { type: 'string' },
        another: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
      },
      additionalProperties: true,
    },
    headers: {},
    params: {},
    cookies: {},
  };

  const parseQuery = (
    query: Record<string, unknown>,
    parameters: ParameterObject[],
  ) => {
    const literalBracketQueryParams = new Set(
      parameters
        .filter(
          (parameter) =>
            parameter.in === 'query' && parameter.name.includes('['),
        )
        .map((parameter) => parameter.name),
    );
    const mutator = new RequestParameterMutator(
      ajv,
      mockApiDoc,
      '/test',
      testValidationSchema,
      literalBracketQueryParams,
    );
    return mutator['handleBracketNotationQueryFields'](query);
  };

  it('should preserve literal bracket notation when defined in the spec', () => {
    const result = parseQuery(
      {
        'filter[name]': 'test',
      },
      [{ name: 'filter[name]', in: 'query', schema: { type: 'string' } }],
    );

    expect(result).to.have.property('filter[name]', 'test');
    expect(result).to.not.have.property('filter');
  });

  it('should parse bracket notation as nested object when not defined in spec', () => {
    const result = parseQuery(
      {
        'user[name]': 'John',
        'user[age]': '30',
      },
      [{ name: 'user', in: 'query', schema: { type: 'object' } }],
    );

    expect(result).to.have.property('user');
    expect(result.user).to.deep.equal({ name: 'John', age: '30' });
    expect(result).to.not.have.property('user[name]');
    expect(result).to.not.have.property('user[age]');
  });

  it('should handle mixed literal and nested bracket notation', () => {
    const result = parseQuery(
      {
        'filter[name]': 'test',
        'user[age]': '30',
      },
      [
        { name: 'filter[name]', in: 'query', schema: { type: 'string' } },
        { name: 'user', in: 'query', schema: { type: 'object' } },
      ],
    );

    expect(result).to.have.property('filter[name]', 'test');
    expect(result).to.have.property('user');
    expect(result.user).to.deep.equal({ age: '30' });
    expect(result).to.not.have.property('filter');
    expect(result).to.not.have.property('user[age]');
  });

  it('should not modify parameters without brackets', () => {
    const result = parseQuery(
      {
        simple: 'value',
        another: 'test',
      },
      [],
    );

    expect(result).to.deep.equal({
      simple: 'value',
      another: 'test',
    });
  });

  it('should parse a single tags[] value into an array', () => {
    const result = parseQuery(
      {
        'tags[]': 'foo',
      },
      [
        {
          name: 'tags',
          in: 'query',
          schema: { type: 'array', items: { type: 'string' } },
        },
      ],
    );

    expect(result).to.deep.equal({ tags: ['foo'] });
  });

  it('should parse repeated tags[] values supplied as an array', () => {
    const result = parseQuery(
      {
        'tags[]': ['foo', 'bar'],
      },
      [
        {
          name: 'tags',
          in: 'query',
          schema: { type: 'array', items: { type: 'string' } },
        },
      ],
    );

    expect(result).to.deep.equal({ tags: ['foo', 'bar'] });
  });

  it('should preserve commas and reserved characters in tags[] values', () => {
    const result = parseQuery(
      {
        'tags[]': ['foo,bar', 'a&b', 'c=d'],
      },
      [
        {
          name: 'tags',
          in: 'query',
          schema: { type: 'array', items: { type: 'string' } },
        },
      ],
    );

    expect(result).to.deep.equal({ tags: ['foo,bar', 'a&b', 'c=d'] });
  });

  it('should preserve a literal tags[] parameter name when defined in the spec', () => {
    const result = parseQuery(
      {
        'tags[]': 'foo',
      },
      [{ name: 'tags[]', in: 'query', schema: { type: 'string' } }],
    );

    expect(result).to.have.property('tags[]', 'foo');
    expect(result).to.not.have.property('tags');
  });
});
