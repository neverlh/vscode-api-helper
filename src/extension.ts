import * as vscode from 'vscode';

import { ConfigManager } from "./core/config-manager";
import { StatusBarManager } from "./core/statusBar-manager";
import { ProxyServer } from "./core/proxy-server";
import { ApiHoverProvider } from "./core/api-hover-provider";
import { TypeGenerator } from "./core/type-generator";
import { ApifoxPlatform } from "./core/apifox";
import { COMMANDS } from "./constants/command";

export async function activate(context: vscode.ExtensionContext) {
  try {
    const configManager = new ConfigManager(context);

    const statusBarManager = new StatusBarManager(configManager);

    const proxyServer = new ProxyServer(configManager);
    await proxyServer.start();

    const apifoxPlatform = new ApifoxPlatform(configManager);

    const typeGenerator = new TypeGenerator(apifoxPlatform);

    // 注册悬停
    const apiHoverProvider = new ApiHoverProvider(configManager);
  
    context.subscriptions.push(vscode.languages.registerHoverProvider([
      { language: 'javascript', scheme: 'file' },
      { language: 'typescript', scheme: 'file' },
      { language: 'javascriptreact', scheme: 'file' },
      { language: 'typescriptreact', scheme: 'file' },
      { language: 'vue', scheme: 'file' },
    ], apiHoverProvider));

    registerCommands(context, { statusBarManager, typeGenerator });

    context.subscriptions.push(statusBarManager);
    context.subscriptions.push(configManager);
    context.subscriptions.push(proxyServer);
    context.subscriptions.push(apifoxPlatform);
    context.subscriptions.push(apiHoverProvider);
    context.subscriptions.push(typeGenerator);
  } catch(error: any) {
    console.error('扩展激活失败', error);

    vscode.window.showErrorMessage(`API Helper 扩展激活失败，错误原因: ${error.message}`);
  }
}

function registerCommands(context: vscode.ExtensionContext, { statusBarManager, typeGenerator }: { statusBarManager: StatusBarManager, typeGenerator: TypeGenerator }) {
  context.subscriptions.push(
    vscode.commands.registerCommand(COMMANDS.switchEnvironment, () => {
      statusBarManager.showEnvironmentPicker();
    }),
    vscode.commands.registerCommand(COMMANDS.generateTypes, async (apiUrl: string, method: string) => {
      typeGenerator.generateTypeDefinition(apiUrl, method);
    }),
  );
}

export function deactivate() {}
