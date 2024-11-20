import * as vscode from 'vscode';

import { ConfigManager } from "./core/config-manager";
import { StatusBarManager, SWITCH_ENVIRONMENT_COMMAND } from "./core/statusBar-manager";



export function activate(context: vscode.ExtensionContext) {
  const configManager = new ConfigManager(context);

  const statusBarManager = new StatusBarManager(configManager);

  registerCommands(context, { statusBarManager });

  dispose(context, { statusBarManager, configManager });
}

/** 资源释放 */
function dispose(context: vscode.ExtensionContext, { statusBarManager, configManager }: { statusBarManager: StatusBarManager, configManager: ConfigManager }) {
  context.subscriptions.push(statusBarManager);
  context.subscriptions.push(configManager);
}

function registerCommands(context: vscode.ExtensionContext, { statusBarManager }: { statusBarManager: StatusBarManager }) {
  context.subscriptions.push(
    vscode.commands.registerCommand(SWITCH_ENVIRONMENT_COMMAND, () => {
      statusBarManager.showEnvironmentPicker();
    })
  );
}

export function deactivate() {}
