/**
 * 根据传入的 TypeScript 代码，生成 Webview 的 HTML 内容
 * @param tsCode TypeScript 代码
 * @returns Webview 的 HTML 内容
 */
export function getWebviewContent(tsCode: string): string {
  const escapedCode = tsCode
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  return /* html */ `
    <!DOCTYPE html>
    <html lang="zh-CN">
    <head>
      <meta charset="UTF-8">
      <style>
        :root {
          --font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          --code-font: var(--vscode-editor-font-family, Consolas, "Courier New", monospace);
        }

        body {
          font-family: var(--font-family);
          font-size: 13px;
          color: var(--vscode-editor-foreground);
          background-color: var(--vscode-editor-background);
          margin: 0;
          padding: 1.2rem 1.5rem;
        }

        h2 {
          margin: 0 0 0.8rem;
          font-size: 1.05rem;
          font-weight: 600;
          color: var(--vscode-foreground);
        }

        .toolbar {
          display: flex;
          gap: 0.5rem;
          margin-bottom: 0.8rem;
        }

        button {
          background: transparent;
          color: var(--vscode-editor-foreground);
          border: 1px solid var(--vscode-editorWidget-border);
          border-radius: 5px;
          padding: 0.3rem 0.7rem;   /* ⬅ 增加了内边距 */
          cursor: pointer;
          font-size: 0.8rem;
          line-height: 1.3;
          transition: background 0.15s ease, color 0.15s ease, border 0.15s ease;
        }
        button:hover {
          background: var(--vscode-button-hoverBackground);
          color: var(--vscode-button-foreground);
          border-color: var(--vscode-button-hoverBackground);
        }

        pre {
          background: var(--vscode-editorWidget-background);
          border: 1px solid var(--vscode-editorWidget-border);
          border-radius: 6px;
          padding: 1rem 1.2rem;   /* ⬅ 代码块也更舒服 */
          overflow-x: auto;
          font-family: var(--code-font);
          font-size: var(--vscode-editor-font-size, 12px);
          line-height: 1.6;
        }

        code {
          color: var(--vscode-editor-foreground);
        }
      </style>
    </head>
    <body>
      <h2>✨ 生成的 TypeScript 类型</h2>
      <div class="toolbar">
        <button onclick="copyCode()">📋 复制</button>
      </div>
      <pre><code id="code-block">${escapedCode}</code></pre>

      <script>
        const vscode = acquireVsCodeApi();
        function copyCode() {
          const code = document.getElementById('code-block').innerText;
          navigator.clipboard.writeText(code).then(() => {
            vscode.postMessage({ type: 'copied' });
          });
        }
      </script>
    </body>
    </html>
  `;
}
