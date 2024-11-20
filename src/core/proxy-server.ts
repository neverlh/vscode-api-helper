import * as vscode from 'vscode';


export class ProxyServer implements vscode.Disposable {
  private readonly _disposables: vscode.Disposable[] = [];

  public dispose() {
    this._disposables.forEach(disposable => disposable.dispose());
    this._disposables.length = 0;
  }
}
