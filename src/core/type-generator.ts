import * as vscode from 'vscode';
// import * as openapiTS from 'openapi-typescript';

export class TypeGenerator implements vscode.Disposable {
  private readonly _disposables: vscode.Disposable[] = [];

  async generateTypeDefinition(apiUrl: string, method: string) {
    
  }

  public dispose() {
    this._disposables.forEach(disposable => disposable.dispose());
    this._disposables.length = 0;

    console.log('TypeGenerator 已被释放');
  }
}