import * as ts from 'typescript';

export class OpenApiToTs {
  private spec: any;
  private components: any;
  private generatedTypes: Set<string> = new Set();
  private processing: Set<string> = new Set();

  /**
   * openapi => types
   * @param spec - 要处理的 OpenAPI 规范对象。
   * @returns 生成的 TypeScript 代码字符串。
   */
  public generateTypesForFirstOperation(spec: any): string {
    // 初始化或重置状态
    this.spec = spec;
    this.components = spec.components || {};
    this.generatedTypes = new Set();
    this.processing = new Set();

    try {
      const apiOperation = this.resolveFirstApiOperation(this.spec.paths);
      const allAstNodes: ts.Node[] = [];

      // 1. 分离并处理 query 和 path 参数
      const parameters = apiOperation.parameters || [];
      const groupedParams = this.groupParametersByIn(parameters);

      if (groupedParams.query) {
        const querySchema = this.createSchemaFromParameters(groupedParams.query);
        allAstNodes.push(...this.generateDependentTypesAST('ReqQueryParams', querySchema));
      }

      if (groupedParams.path) {
        const pathSchema = this.createSchemaFromParameters(groupedParams.path);
        allAstNodes.push(...this.generateDependentTypesAST('ReqPathParams', pathSchema));
      }

      // 2. 处理请求体
      const requestBodySchema = this.findFirstRequestSchema(apiOperation.requestBody);
      if (requestBodySchema) {
        allAstNodes.push(...this.generateDependentTypesAST('ReqBody', requestBodySchema));
      }

      // 3. 处理响应
      const resSchema = this.findFirstResponseSchema(apiOperation.responses);
      if (resSchema) {
        allAstNodes.push(...this.generateDependentTypesAST('Res', resSchema));
      }

      return this.nodesToString(allAstNodes);
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`Failed to generate types: ${error.message}`);
      }
      throw new Error(`An unknown error occurred during type generation.`);
    }
  }

  /**
   * 将 TypeScript AST 节点数组转换为格式化的字符串。
   * @param nodes - AST 节点数组。
   * @returns 格式化的 TypeScript 代码字符串。
   */
  private nodesToString(nodes: ts.Node[]): string {
    const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed });
    const sourceFile = ts.createSourceFile('temp.ts', '', ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
    return nodes.map(node => printer.printNode(ts.EmitHint.Unspecified, node, sourceFile)).join('\n\n');
  }

  /**
   * 递归地解析 OpenAPI Schema 并生成对应的 TypeScript 类型节点。
   * @param schema - 要解析的 OpenAPI Schema 对象。
   * @param refs - 用于收集过程中遇到的所有 `$ref` 的 Set。
   * @returns 生成的 TypeScript AST 类型节点。
   */
  private parseSchema(schema: any, refs: Set<string>): ts.TypeNode {
    if (!schema) {
      return ts.factory.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword);
    }

    if (schema.$ref) {
      const refName = schema.$ref.replace('#/components/schemas/', '');
      // 明确的错误处理：检查引用是否存在
      if (!this.components.schemas?.[refName]) {
        throw new Error(`Reference not found: Cannot resolve $ref '${schema.$ref}'`);
      }
      refs.add(refName);
      return ts.factory.createTypeReferenceNode(refName);
    }

    if (schema.oneOf || schema.anyOf) {
      const schemas = schema.oneOf || schema.anyOf;
      return ts.factory.createUnionTypeNode(schemas.map((s: any) => this.parseSchema(s, refs)));
    }

    if (schema.allOf) {
      return ts.factory.createIntersectionTypeNode(schema.allOf.map((s: any) => this.parseSchema(s, refs)));
    }

    if (schema.enum) {
      const literalTypes = schema.enum.map((value: any) => {
        if (typeof value === 'string') return ts.factory.createLiteralTypeNode(ts.factory.createStringLiteral(value));
        if (typeof value === 'number') return ts.factory.createLiteralTypeNode(ts.factory.createNumericLiteral(value));
        if (typeof value === 'boolean') return ts.factory.createLiteralTypeNode(value ? ts.factory.createTrue() : ts.factory.createFalse());
        if (value === null) return ts.factory.createLiteralTypeNode(ts.factory.createNull());
        return ts.factory.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword);
      });
      return literalTypes.length === 1 ? literalTypes[0]! : ts.factory.createUnionTypeNode(literalTypes);
    }

    if (schema.type === 'array') {
      return ts.factory.createArrayTypeNode(this.parseSchema(schema.items ?? { type: 'any' }, refs));
    }

    if (schema.type === 'object' && schema.properties) {
      const propertySignatures = Object.entries(schema.properties).map(([key, value]: [string, any]) => {
        const isRequired = schema.required?.includes(key);
        return ts.factory.createPropertySignature(
          undefined,
          key,
          isRequired ? undefined : ts.factory.createToken(ts.SyntaxKind.QuestionToken),
          this.parseSchema(value, refs)
        );
      });
      return ts.factory.createTypeLiteralNode(propertySignatures);
    }

    return ts.factory.createKeywordTypeNode(this.mapOpenApiType(schema.type));
  }

  /**
   * 为给定的 Schema 生成类型别名 AST，并递归处理其所有依赖的 $ref。
   * @param name - 要生成的类型别名的名称。
   * @param schema - 类型的 OpenAPI Schema。
   * @returns 一个包含当前类型及其所有依赖类型的 AST 节点数组。
   */
  private generateDependentTypesAST(name: string, schema: any): ts.Node[] {
    // 如果类型已生成，则直接返回
    if (this.generatedTypes.has(name)) {
      return [];
    }
    // 如果类型正在处理中，说明遇到了循环引用
    if (this.processing.has(name)) {
      return []; // 直接返回，避免无限递归，上层会创建 TypeReference
    }

    this.processing.add(name); // 标记为正在处理

    const refs = new Set<string>();
    const typeNode = this.parseSchema(schema, refs);

    const currentTypeNode = ts.factory.createTypeAliasDeclaration(
      [ts.factory.createModifier(ts.SyntaxKind.ExportKeyword)],
      name,
      undefined,
      typeNode
    );

    const nodes: ts.Node[] = [];

    // 递归生成所有依赖的类型
    for (const ref of refs) {
      const refSchema = this.components.schemas?.[ref];
      if (refSchema) {
        nodes.push(...this.generateDependentTypesAST(ref, refSchema));
      }
    }

    nodes.push(currentTypeNode); // 先添加依赖，再添加自身

    this.processing.delete(name); // 处理完成
    this.generatedTypes.add(name); // 标记为已生成

    return nodes;
  }

  // --- 辅助方法 ---

  private groupParametersByIn(parameters: any[]): Record<string, any[]> {
    return parameters.reduce((acc, param) => {
      const location = param.in || 'unknown';
      if (!acc[location]) {
        acc[location] = [];
      }
      acc[location].push(param);
      return acc;
    }, {} as Record<string, any[]>);
  }

  private mapOpenApiType(type: string | undefined): ts.KeywordTypeSyntaxKind {
    switch (type) {
      case 'string': return ts.SyntaxKind.StringKeyword;
      case 'boolean': return ts.SyntaxKind.BooleanKeyword;
      case 'number': case 'integer': return ts.SyntaxKind.NumberKeyword;
      default: return ts.SyntaxKind.AnyKeyword;
    }
  }

  private resolveFirstApiOperation(paths: Record<string, any>) {
    const pathKeys = Object.keys(paths);
    if (pathKeys.length === 0) throw new Error('No paths found in OpenAPI spec');
    const firstPathKey = pathKeys[0]!;
    const pathItem = paths[firstPathKey];
    const methodKeys = Object.keys(pathItem);
    if (methodKeys.length === 0) throw new Error(`No methods found under path ${firstPathKey}`);
    const firstMethodKey = methodKeys[0]!;
    return pathItem[firstMethodKey];
  }

  private createSchemaFromParameters(parameters: any[]): any {
    const properties: Record<string, any> = {};
    const required: string[] = [];
    for (const param of parameters) {
      if (param.schema) {
        properties[param.name] = param.schema;
        if (param.required) required.push(param.name);
      }
    }
    return { type: 'object', properties, required: required.length > 0 ? required : undefined };
  }

  private findFirstRequestSchema(requestBody: any): any | undefined {
    const content = requestBody?.content;
    if (!content) return undefined;
    const firstContentTypeKey = Object.keys(content)[0];
    return firstContentTypeKey ? content[firstContentTypeKey]?.schema : undefined;
  }

  private findFirstResponseSchema(responses: any): any | undefined {
    if (!responses) return undefined;
    const successStatusCode = ['200', '201'].find(code => responses[code]);
    if (!successStatusCode) return undefined;
    const successResponse = responses[successStatusCode];
    const content = successResponse?.content;
    if (!content) return undefined;
    const firstContentTypeKey = Object.keys(content)[0];
    return firstContentTypeKey ? content[firstContentTypeKey]?.schema : undefined;
  }
}