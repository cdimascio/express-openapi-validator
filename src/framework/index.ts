import * as fs from 'fs';
import * as path from 'path';
import * as cloneDeep from 'lodash.clonedeep';
import * as $RefParser from './ref-parser';
import { OpenAPISchemaValidator } from './openapi.schema.validator';
import { BasePath } from './base.path';
import { encodeInvalidRefs } from './encode.refs';
import { recordParameterDefaults } from '../middlewares/parsers/util';
import {
  OpenAPIFrameworkArgs,
  OpenAPIFrameworkInit,
  OpenAPIFrameworkVisitor,
  OpenAPIV3,
} from './types';

export class OpenAPIFramework {
  private readonly args: OpenAPIFrameworkArgs;
  private readonly loggingPrefix: string = 'openapi.validator: ';

  constructor(args: OpenAPIFrameworkArgs) {
    this.args = args;
  }

  public async initialize(
    visitor: OpenAPIFrameworkVisitor,
  ): Promise<OpenAPIFrameworkInit> {
    const args = this.args;
    const apiDoc = await this.loadSpec(args.apiDoc, args.$refParser);

    const basePathObs = this.getBasePathsFromServers(apiDoc.servers);
    const basePaths = Array.from(
      basePathObs.reduce((acc, bp) => {
        bp.all().forEach((path) => acc.add(path));
        return acc;
      }, new Set<string>()),
    );
    const validateApiSpec =
      'validateApiSpec' in args ? !!args.validateApiSpec : true;
    const validator = new OpenAPISchemaValidator({
      version: apiDoc.openapi,
      validateApiSpec,
      // extensions: this.apiDoc[`x-${args.name}-schema-extension`],
    });

    if (validateApiSpec) {
      let apiDocValidation = validator.validate(apiDoc);
      if (encodeInvalidRefs(apiDoc, apiDocValidation.errors)) {
        apiDocValidation = validator.validate(apiDoc);
      }

      if (apiDocValidation.errors.length) {
        console.error(`${this.loggingPrefix}Validating schema`);
        console.error(
          `${this.loggingPrefix}validation errors`,
          JSON.stringify(apiDocValidation.errors, null, '  '),
        );
        throw new Error(
          `${this.loggingPrefix}args.apiDoc was invalid.  See the output.`,
        );
      }
    }
    const getApiDoc = () => {
      return apiDoc;
    };

    this.sortApiDocTags(apiDoc);

    if (visitor.visitApi) {
      // const basePaths = basePathObs;
      visitor.visitApi({
        basePaths,
        getApiDoc,
      });
    }
    return {
      apiDoc,
      basePaths,
    };
  }

  private loadSpec(
    filePath: string | object,
    $refParser: { mode: 'bundle' | 'dereference' } = { mode: 'bundle' },
  ): Promise<OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1> {
    // Because of this issue ( https://github.com/APIDevTools/json-schema-ref-parser/issues/101#issuecomment-421755168 )
    // We need this workaround ( use '$RefParser.dereference' instead of '$RefParser.bundle' ) if asked by user
    let source = filePath;
    if (typeof filePath === 'string') {
      const origCwd = process.cwd();
      source = path.resolve(origCwd, filePath);
      if (!fs.existsSync(source)) {
        throw new Error(
          `${this.loggingPrefix}spec could not be read at ${filePath}`,
        );
      }
    }
    // Get document, or throw exception on error
    const doc =
      $refParser.mode === 'dereference'
        ? this.dereferenceSpec(source)
        : $RefParser.bundle(source);
    return doc as Promise<OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1>;
  }

  private async dereferenceSpec(source: string | object) {
    // Both parsers modify an object input, so bundle a copy first. Some specs
    // only dereference (see the issue above), and those get no inferred default.
    const bundled = await $RefParser
      .bundle(typeof source === 'string' ? source : cloneDeep(source))
      .catch(() => undefined);
    const doc = await $RefParser.dereference(source);
    recordParameterDefaults(
      doc as OpenAPIV3.DocumentV3,
      bundled as OpenAPIV3.DocumentV3,
    );
    return doc;
  }

  private sortApiDocTags(apiDoc: OpenAPIV3.DocumentV3 | OpenAPIV3.DocumentV3_1): void {
    if (apiDoc && Array.isArray(apiDoc.tags)) {
      apiDoc.tags.sort((a, b): number => {
        return a.name < b.name ? -1 : 1;
      });
    }
  }

  private getBasePathsFromServers(
    servers: OpenAPIV3.ServerObject[],
  ): BasePath[] {
    if (!servers || servers.length === 0) {
      return [new BasePath({ url: '' })];
    }
    const basePathsMap: { [key: string]: BasePath } = {};
    for (const server of servers) {
      const basePath = new BasePath(server);
      basePathsMap[basePath.expressPath] = basePath;
    }
    return Object.keys(basePathsMap).map((key) => basePathsMap[key]);
  }
}
