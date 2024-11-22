import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { ApiHelperConfig } from '../types';

export class ConfigManager implements vscode.Disposable {
  private context: vscode.ExtensionContext;
  private rootPath: string = '';
  private configFilePath: string = '';
  private config: ApiHelperConfig | null = null;
  private currentEnvironment: string = '';
  private configWatcher: vscode.FileSystemWatcher | null = null;

  private readonly _disposables: vscode.Disposable[] = [];
  private readonly _onConfigChange = new vscode.EventEmitter<void>();
  public readonly onConfigChange = this._onConfigChange.event;
  private readonly _onEnvironmentChange = new vscode.EventEmitter<void>();
  public readonly onEnvironmentChange = this._onEnvironmentChange.event;

  constructor(context: vscode.ExtensionContext) {
    this.context = context;
    this.handleWorkspaceChange();

    this._disposables.push(
      vscode.workspace.onDidChangeWorkspaceFolders(() => this.handleWorkspaceChange())
    );
  }

  private getSingleWorkspaceFolder(): vscode.WorkspaceFolder | undefined {
    const folders = vscode.workspace.workspaceFolders;
    return folders?.length === 1 ? folders[0] : undefined;
  }

  private handleWorkspaceChange() {
    if (this.configWatcher) {
      this.configWatcher.dispose();
      this.configWatcher = null;
    }

    const workspaceFolder = this.getSingleWorkspaceFolder();
    if (workspaceFolder) {
      this.rootPath = workspaceFolder.uri.fsPath;
      this.configFilePath = path.join(this.rootPath, 'api-helper.config.json');
      this.watchConfigFile(workspaceFolder);
      this.loadConfigFile();
    } else {
      this.rootPath = '';
      this.configFilePath = '';
      this.resetConfig();
    }
  }

  // 文件监听
  private watchConfigFile(folder: vscode.WorkspaceFolder) {
    // 创建文件监听器，监听工作区根目录下的 api-helper.config.json
    const pattern = new vscode.RelativePattern(folder, 'api-helper.config.json');
    this.configWatcher = vscode.workspace.createFileSystemWatcher(pattern);

    // 监听文件创建事件
    this.configWatcher.onDidCreate((uri) => {
      console.log(`配置文件被创建: ${uri.fsPath}`);
      this.loadConfigFile();
    });

    // 监听文件修改事件
    this.configWatcher.onDidChange((uri) => {
      console.log(`配置文件被修改: ${uri.fsPath}`);
      this.loadConfigFile();
    });

    // 监听文件删除事件
    this.configWatcher.onDidDelete((uri) => {
      console.log(`配置文件被删除: ${uri.fsPath}`);
      this.resetConfig();
    });
  }

  // 重置配置
  private resetConfig() {
    this.config = null;
    this.currentEnvironment = '';
    console.log('配置已重置');

    this._onConfigChange.fire();
  }

  private loadConfigFile() {
    if (!this.configFilePath) {
      this.resetConfig();
      return;
    }

    try {
      const configContent = fs.readFileSync(this.configFilePath, 'utf-8');
      const config = JSON.parse(configContent) as ApiHelperConfig;

      if (!this.validateConfig(config)) {
        vscode.window.showErrorMessage('API Helper: 配置文件格式不正确');
        this.resetConfig();
        return;
      }

      this.config = config;
      this.onConfigUpdated();
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        // 配置文件不存在，静默处理
        this.resetConfig();
      } else {
        // 解析失败或其他读取错误
        console.error(`配置文件加载失败: ${error}`);
        vscode.window.showErrorMessage(`API Helper: 配置文件加载失败 ${(error as Error).message}`);
        this.logErrorDetails('配置文件加载失败', {
          configFilePath: this.configFilePath,
          error: (error as Error).message,
          stack: (error as Error).stack,
        });
        this.resetConfig();
      }
    }
  }

  private validateConfig(config: any): boolean {
    if (typeof config !== 'object' || !config) {
      return false;
    }

    if (typeof config.environments !== 'object' || !config.environments) {
      return false;
    }

    // 至少有一个环境
    if (Object.keys(config.environments).length === 0) {
      return false;
    }

    for (const [environmentName, environment] of Object.entries<any>(config.environments)) {
      if (typeof environment !== 'object' || !environment) {
        return false;
      }

      // 验证每条规则
      for (const [path, rule] of Object.entries<any>(environment)) {
        if (!rule.target || typeof rule.target !== 'string') {
          console.error(`环境 "${environmentName}" 的路径 "${path}" 缺少有效的目标地址`);
          return false;
        }
      }
    }
    
    return true;
  }

  private logErrorDetails(message: string, details: any) {
    // 记录错误到本地文件 方便上报错误 解决问题
  }

  private onConfigUpdated() {
    const lastEnvironment = this.getLastEnvironment();
    const environments = this.getEnvironments();

    if (lastEnvironment && environments.includes(lastEnvironment)) {
      this.currentEnvironment = lastEnvironment;
    } else {
      if (environments.length > 0) {
        this.currentEnvironment = environments[0];
      } else {
        this.currentEnvironment = '';
      }
    }
    
    this._onConfigChange.fire();
  }

  private getLastEnvironment() {
    const lastEnvironment = this.context.globalState.get<string>(`lastEnvironment_${this.rootPath}`);
    return lastEnvironment || '';
  }

  public getEnvironments() {
    return Object.keys(this.config?.environments || {});
  }

  public getCurrentEnvironment() {
    return this.currentEnvironment;
  }

  public async setCurrentEnvironment(environmentName: string) {
    const environment = this.config?.environments[environmentName];

    if (!environment) {
      console.error(`环境 "${environmentName}" 不存在`);
      return;
    }

    this.currentEnvironment = environmentName;
    await this.context.globalState.update(`lastEnvironment_${this.rootPath}`, environmentName);

    this._onEnvironmentChange.fire();
  }

  /** 获取根路径 */
  public getRootPath() {
    return this.rootPath;
  }

  /** 获取代理服务器端口 */
  public getProxyServerPort() {
    return this.config?.proxyServerPort;
  }

  /** 获取当前环境的代理规则 */
  public getProxyRules() {
    if (!this.config || !this.config.environments || !this.config.environments[this.currentEnvironment]) {
      return {};
    }

    return this.config.environments[this.currentEnvironment];
  }

  /** 获取平台配置 */
  public getApiPlatformConfig() {
    return this.config?.apiPlatform || null;
  }

  /** 根据接口url获取对应项目配置 */
  public getApiPlatformConfigByUrl(url: string) {
    const apiPlatformConfig = this.getApiPlatformConfig();

    return apiPlatformConfig?.apiMap?.find((api) => {
      if (typeof api.apiPrefix === 'string') {
        return url.startsWith(api.apiPrefix);
      } else {
        return api.apiPrefix.some((prefix) => url.startsWith(prefix));
      }
    });
  }

  public dispose() {
    this._disposables.forEach(disposable => disposable.dispose());
    this._disposables.length = 0;

    // 释放文件监听器
    this.configWatcher?.dispose();
    this.configWatcher = null;

    this._onConfigChange.dispose();
    this._onEnvironmentChange.dispose();

    // 重置状态
    this.config = null;
    this.currentEnvironment = '';
    this.rootPath = '';
    this.configFilePath = '';
    console.log('ConfigManager 已被释放');
  }
}