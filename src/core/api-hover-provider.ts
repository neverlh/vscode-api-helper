import * as vscode from 'vscode';
import { ConfigManager } from "./config-manager";
import { COMMANDS } from "./constants/command";



export class ApiHoverProvider implements vscode.HoverProvider, vscode.Disposable {
  private configManager: ConfigManager;
  private apiPrefixes: string[] = [];

  private readonly _disposables: vscode.Disposable[] = [];

  constructor(configManager: ConfigManager) {
    this.configManager = configManager;

    this.initApiPrefixes();
    this._disposables.push(this.configManager.onConfigChange(() => {
      this.initApiPrefixes();
    }));
  }

  private initApiPrefixes() {
    const apiPlatformConfig = this.configManager.getApiPlatformConfig();
    if (!apiPlatformConfig) {
      return;
    }

    this.apiPrefixes = (apiPlatformConfig.apiMap || []).flatMap((api) => api.apiPrefix).filter(Boolean);
  }

  async provideHover(document: vscode.TextDocument, position: vscode.Position, token: vscode.CancellationToken): Promise<vscode.Hover | null> {
    if (token.isCancellationRequested) {
      return null;
    }

    if (this.apiPrefixes.length === 0) {
      return null; 
    }

    // 获取当前行文本
    const lineText = document.lineAt(position.line).text;

    const apiUrl = this.extractApiUrl(lineText, position.character);

    if (!apiUrl) {
      console.log('apiUrl is empty');
      return null;
    }

    const method = this.extractMethod(document, position.line);

    const hoverContent = await this.createHoverContent(apiUrl, method);

    return new vscode.Hover(hoverContent);
  }

  /** 目前只支持单行url提取 */
  private extractApiUrl(lineText: string, position: number) {
    const escaped = this.apiPrefixes.map(p => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

    const regex = new RegExp(
      `["'\`](${escaped.join("|")})([a-zA-Z0-9_\\/\\-{}:\\$\\{\\.\\}?&=]*)["'\`]`,
      "g"
    );

    let match;
    while ((match = regex.exec(lineText)) !== null) {
      const fullMatchStart = match.index;
      const fullMatchEnd = fullMatchStart + match[0].length;

      // 检查光标是否在匹配范围内
      if (position >= fullMatchStart && position <= fullMatchEnd) {
        let url = match[1] + match[2];

        // 将模板字符串 ${user.id} 转成 {id}
        url = url.replace(/\$\{([a-zA-Z0-9_\.]+)\}/g, (_, v) => {
          const parts = v.split('.');
          return `{${parts[parts.length - 1]}}`;
        });

        // 去掉 query 参数
        const idx = url.indexOf("?");
        if (idx >= 0) url = url.substring(0, idx);

        return url;
      }
    }

    return null;

  }

  private extractMethod(document: vscode.TextDocument, urlLine: number, maxLines = 5) {
    const totalLines = document.lineCount;

    // 内部提取函数，匹配 HTTP 方法
    const extract = (lineText: string): string | null => {
      const match = lineText.match(/\b(get|post|put|delete|patch)\b/i);
      if (match) return match[1].toUpperCase();
      return null;
    };

    // 1️⃣ 检查当前行
    let method = extract(document.lineAt(urlLine).text);
    if (method) return method;

    // 3️⃣ 向下扫描
    for (let i = 1; i <= maxLines && urlLine + i < totalLines; i++) {
      const lineText = document.lineAt(urlLine + i).text;
      if (lineText.trim() === '') break; // 遇空行停止
      method = extract(lineText);
      if (method) return method;
    }

    // 2️⃣ 向上扫描
    for (let i = 1; i <= maxLines && urlLine - i >= 0; i++) {
      const lineText = document.lineAt(urlLine - i).text;
      if (lineText.trim() === '') break; // 遇空行停止
      method = extract(lineText);
      if (method) return method;
    }

    return null; // 未找到
  }

  private createHoverContent(apiUrl: string, method: string | null) {
    const markdownString = new vscode.MarkdownString();

    markdownString.isTrusted = true; // 允许命令 URI

    markdownString.appendMarkdown(`### API路径: \`${apiUrl}\`\n`);

    markdownString.appendMarkdown(`### 请求方法: \`${method ? method : '没有查找到请求方法 无法生成类型'}\`\n`);

    if (!method) {
      return markdownString;
    }

    // 添加命令按钮 - 生成类型
    const generateTypeArgs = encodeURIComponent(JSON.stringify([apiUrl, method]));
    markdownString.appendMarkdown(`[生成TypeScript类型](command:${COMMANDS.generateTypes}?${generateTypeArgs})\n\n`);

    return markdownString;
  }

  dispose() {
    this._disposables.forEach(disposable => disposable.dispose());
    this._disposables.length = 0;
  }
}
