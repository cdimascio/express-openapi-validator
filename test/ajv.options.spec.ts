import { expect } from 'chai';
import { NormalizedOpenApiValidatorOpts } from '../src/framework/types';
import { AjvOptions } from '../src/framework/ajv/options';

describe('AjvOptions', () => {
  // hard code base options
  // These are normalized when express-openapi-validator parses options, however
  // this test bypasses that, thus we manually set them to expected values
  const baseOptions: NormalizedOpenApiValidatorOpts = {
    apiSpec: './spec',
    validateApiSpec: false,
    validateRequests: {
      allowUnknownQueryParameters: false,
      coerceTypes: false,
    },
    validateResponses: {
      coerceTypes: false,
      removeAdditional: true,
    },
    serDes: [],
    formats: {},
    validateSecurity: false,
    fileUploader: {},
    $refParser: { mode: 'bundle' },
    operationHandlers: false,
    validateFormats: true,
  };

  it('should not validate schema for requests since schema is validated on startup', async () => {
    const ajv = new AjvOptions(baseOptions);
    const options = ajv.request;
    expect(options.validateSchema).to.be.false;
  });

  it('should not validate schema for response since schema is validated on startup', async () => {
    const ajv = new AjvOptions(baseOptions);
    const options = ajv.response;
    expect(options.validateSchema).to.be.false;
  });

  it('should not validate schema for preprocessor since schema is validated on startup', async () => {
    const ajv = new AjvOptions(baseOptions);
    const options = ajv.preprocessor;
    expect(options.validateSchema).to.be.false;
  });

  it('should not validate schema for multipart since schema is validated on startup', async () => {
    const ajv = new AjvOptions(baseOptions);
    const options = ajv.multipart;
    expect(options.validateSchema).to.be.false;
  });

  it('should set serdes deserialize', () => {
    const ajv = new AjvOptions({
      ...baseOptions,
      serDes: [
        {
          format: 'custom-1',
          deserialize: () => 'test',
        },
      ],
    });
    const options = ajv.preprocessor;
    expect(options.serDesMap['custom-1']).has.property('deserialize');
    expect(options.serDesMap['custom-1']).does.not.have.property('serialize');
  });

  it('should set serdes serialize', () => {
    const ajv = new AjvOptions({
      ...baseOptions,
      serDes: [
        {
          format: 'custom-1',
          serialize: () => 'test',
        },
      ],
    });
    const options = ajv.preprocessor;
    expect(options.serDesMap).has.property('custom-1');
    expect(options.serDesMap['custom-1']).has.property('serialize');
    expect(options.serDesMap['custom-1']).does.not.have.property('deserialize');
  });

  it('should set serdes serialize and deserialize', () => {
    const ajv = new AjvOptions({
      ...baseOptions,
      serDes: [
        {
          format: 'custom-1',
          serialize: () => 'test',
          deserialize: (s) => {},
        },
      ],
    });
    const options = ajv.preprocessor;
    expect(options.serDesMap).has.property('custom-1');
    expect(options.serDesMap['custom-1']).has.property('serialize');
    expect(options.serDesMap['custom-1']).has.property('deserialize');
  });

  it('should set serdes serialize and deserialize separately', () => {
    const ajv = new AjvOptions({
      ...baseOptions,
      serDes: [
        {
          format: 'custom-1',
          serialize: () => 'test',
        },
        {
          format: 'custom-1',
          deserialize: () => 'test',
        },
        {
          format: 'custom-1',
          serialize: () => 'test',
        },
      ],
    });
    const options = ajv.preprocessor;
    expect(options.serDesMap).has.property('custom-1');
    expect(options.serDesMap['custom-1']).has.property('serialize');
    expect(options.serDesMap['custom-1']).has.property('deserialize');
  });

  it('should handle discriminator parameter when not specified (undefined by default)', () => {
    const ajv = new AjvOptions(baseOptions);
    const options = ajv.request;
    expect(options.discriminator).to.be.undefined;
  });

  it('should set discriminator to true when specified', () => {
    const ajv = new AjvOptions({
      ...baseOptions,
      validateRequests: {
        ...baseOptions.validateRequests,
        discriminator: true,
      },
    });
    const options = ajv.request;
    expect(options.discriminator).to.be.true;
  });

  it('should set discriminator to false when specified', () => {
    const ajv = new AjvOptions({
      ...baseOptions,
      validateRequests: {
        ...baseOptions.validateRequests,
        discriminator: false,
      },
    });
    const options = ajv.request;
    expect(options.discriminator).to.be.false;
  });

  it('should pass multipleOfPrecision to every Ajv instance', () => {
    const ajv = new AjvOptions({ ...baseOptions, multipleOfPrecision: 6 });
    expect(ajv.request.multipleOfPrecision).to.equal(6);
    expect(ajv.response.multipleOfPrecision).to.equal(6);
    expect(ajv.preprocessor.multipleOfPrecision).to.equal(6);
    expect(ajv.multipart.multipleOfPrecision).to.equal(6);
  });

  it('should leave multipleOfPrecision unset when it is null', () => {
    const ajv = new AjvOptions({
      ...baseOptions,
      multipleOfPrecision: null as unknown as number,
    });
    expect(ajv.request).to.not.have.property('multipleOfPrecision');
    expect(ajv.response).to.not.have.property('multipleOfPrecision');
  });

  it('should pass multipleOfPrecision 0 through to Ajv', () => {
    const ajv = new AjvOptions({ ...baseOptions, multipleOfPrecision: 0 });
    expect(ajv.request.multipleOfPrecision).to.equal(0);
    expect(ajv.response.multipleOfPrecision).to.equal(0);
  });

  it('should leave multipleOfPrecision unset when not specified', () => {
    const ajv = new AjvOptions(baseOptions);
    expect(ajv.request).to.not.have.property('multipleOfPrecision');
    expect(ajv.response).to.not.have.property('multipleOfPrecision');
    expect(ajv.preprocessor).to.not.have.property('multipleOfPrecision');
    expect(ajv.multipart).to.not.have.property('multipleOfPrecision');
  });
});
