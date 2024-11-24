import * as vscode from 'vscode';
import { ApifoxPlatform } from './apifox';
import { OpenApiToTs } from './openapi-to-ts';
import { getWebviewContent } from '../utils/webview';

export class TypeGenerator implements vscode.Disposable {
  private apifoxPlatform: ApifoxPlatform;
  private openApiToTs: OpenApiToTs;
  private readonly _disposables: vscode.Disposable[] = [];
  private panel?: vscode.WebviewPanel; // 保存面板引用

  constructor(apifoxPlatform: ApifoxPlatform) {
    this.apifoxPlatform = apifoxPlatform;
    this.openApiToTs = new OpenApiToTs();
  }

  /** 生成接口类型 TypeScript 字符串 */
  async generateTypeDefinition(apiUrl: string, method: string) {    
    try {
      const apiMetadata = await this.apifoxPlatform.getApiOpenApiSpec(apiUrl, method);
      const typeDefinition = this.openApiToTs.generateTypesForFirstOperation(apiMetadata);

      if (this.panel) {
        this.panel.reveal(vscode.ViewColumn.One);
        this.panel.webview.html = getWebviewContent(typeDefinition);
      } else {
        this.panel = vscode.window.createWebviewPanel(
          'generatedTypes',
          '生成的 TypeScript 类型',
          vscode.ViewColumn.One,
          { enableScripts: true }
        );
        this.panel.webview.html = getWebviewContent(typeDefinition);

        this.panel.onDidDispose(() => {
          this.panel = undefined;
        }, null, this._disposables);
      }

    } catch (error: any) {
      console.error('生成 TypeScript 类型失败:', error);
      vscode.window.showErrorMessage('生成 TypeScript 类型失败' + `失败原因: ${error.message}`);
    }
  }

  public dispose() {
    this._disposables.forEach(d => d.dispose());
    this._disposables.length = 0;
    this.panel?.dispose();  // 主动销毁面板
    console.log('TypeGenerator 已被释放');
  }
}
