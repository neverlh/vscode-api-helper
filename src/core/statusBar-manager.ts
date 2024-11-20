import * as vscode from 'vscode';
import { ConfigManager } from './config-manager';

/** 切换环境命令 */
export const SWITCH_ENVIRONMENT_COMMAND = 'api-helper.switchEnvironment';

export class StatusBarManager implements vscode.Disposable {
  private statusBarItem: vscode.StatusBarItem;
  private configManager: ConfigManager;

  private readonly _disposables: vscode.Disposable[] = [];

  constructor(configManager: ConfigManager) {
    this.configManager = configManager;

    // 创建状态栏项
    this._disposables.push(
      this.statusBarItem = vscode.window.createStatusBarItem(
        vscode.StatusBarAlignment.Right, 
        1
      )
    );

    this.statusBarItem.command = SWITCH_ENVIRONMENT_COMMAND;

    // 初始更新状态栏
    this.update();
    this.statusBarItem.show();

    this.registerEvents();
  }

  /** 事件注册 */
  private registerEvents() {
    this._disposables.push(
      this.configManager.onConfigChange(() => {
        this.update();
      })
    );
  }

  public update() {
    const currentEnvironment = this.configManager.getCurrentEnvironment();

    this.statusBarItem.text = currentEnvironment 
      ? `API Helper: ${currentEnvironment}`
      : `API Helper`;
    this.statusBarItem.tooltip = currentEnvironment
      ? `当前接口环境: ${currentEnvironment}`
      : `当前没有接口环境`;

    this.statusBarItem.show();
  }

  public async showEnvironmentPicker() {
    try {
      const environments = this.configManager.getEnvironments();
      const currentEnv = this.configManager.getCurrentEnvironment();

      if (environments.length === 0) {
        vscode.window.showInformationMessage('没有可用的环境配置');
        return;
      }

      const quickPick = vscode.window.createQuickPick();
      quickPick.placeholder = '选择API环境';
      quickPick.items = environments.map(env => ({
        label: env,
        description: env === currentEnv ? '(当前环境)' : '',
      }));
      
      if (currentEnv) {
        quickPick.activeItems = quickPick.items.filter(i => i.label === currentEnv);
      }

      quickPick.onDidHide(() => quickPick.dispose());

      quickPick.onDidChangeSelection(async (selection) => {
        if (selection[0]) {
          const selectedEnv = selection[0].label;
          if (selectedEnv !== currentEnv) {
            try {
              await this.configManager.setCurrentEnvironment(selectedEnv);
              this.update();

              vscode.window.showInformationMessage(`已切换到${selectedEnv}环境`);
            } catch (error) {
              vscode.window.showErrorMessage(`环境切换失败: ${(error as Error).message}`);
            }
          }
          quickPick.hide();
        }
      });

      quickPick.show();
    } catch (error) {
      vscode.window.showErrorMessage(`环境切换失败: ${(error as Error).message}`);
    }
  }

  public dispose() {
    this._disposables.forEach(disposable => disposable.dispose());
    this._disposables.length = 0;
    
    console.log('StatusBarManager 已被释放');
  }
}