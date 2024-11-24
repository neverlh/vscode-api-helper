import * as vscode from 'vscode';
import http from "http";
import express, { Request, Response, RequestHandler } from 'express';
import cors from "cors";
import { createProxyMiddleware, Options } from "http-proxy-middleware";

import { ConfigManager } from './config-manager';

import { PROXY_SERVER_STATUS, ProxyRule } from '../types';
import { isEqual } from "../utils/object";


export class ProxyServer implements vscode.Disposable {
  private app: express.Express;
  private port: number = 3000;
  private server: http.Server | null = null;
  private status: PROXY_SERVER_STATUS = PROXY_SERVER_STATUS.STOPPED;

  private restartAttempts: number = 0;
  private MAX_RESTART_ATTEMPTS: number = 3;
  private healthCheckInterval: NodeJS.Timeout | null = null;

  private proxyRules: Record<string, ProxyRule> = {};
  private proxyMiddlewares: Map<string, RequestHandler> = new Map();

  private configManager: ConfigManager;
  private readonly _disposables: vscode.Disposable[] = [];

  constructor(configManager: ConfigManager) {
    this.configManager = configManager;
    this.app = express();

    this.setBasicMiddleware();
    this.registerEvents();
  }

  private registerEvents() {
    this._disposables.push(
      this.configManager.onConfigChange(() => {
        if (this.port !== this.configManager.getProxyServerPort()) {
          this.restart();
        } else {
          this.updateProxyRules();
        }
      }),
      this.configManager.onEnvironmentChange(() => {
        this.updateProxyRules(true);
      })
    );
  }

  /** 设置 express 基本中间件 */
  private setBasicMiddleware() {
    this.app.use((req: Request, res: Response, next: express.NextFunction) => {
      const timestamp = new Date().toISOString();
      console.log(`[${timestamp}] ${req.method} ${req.url}`);
      const startTime = Date.now();
      res.on('finish', () => {
        const duration = Date.now() - startTime;
        console.log(`[${timestamp}] ${req.method} ${req.url} ${res.statusCode} ${duration}ms`);
      });
      next();
    });

    this.app.use(cors());

    // 健康检查
    this.app.get('/__health', (req: Request, res: Response) => {
      res.status(200).json({
        status: 'ok',
        serverStatus: this.status,
      });
    });

    // 错误处理中间件
    this.app.use((err: any, req: Request, res: Response, next: express.NextFunction) => {
      console.error('代理服务器错误', err);
      res.status(500).json({
        error: '代理服务器错误',
        message: err.message,
      });
    });
  }

  /** 启动代理服务器 */
  public async start() {
    if (this.status === PROXY_SERVER_STATUS.RUNNING) {
      console.log('代理服务器已启动');
      return;
    }

    this.port = this.configManager.getProxyServerPort() || 3000;

    this.setStatus(PROXY_SERVER_STATUS.STARTING);

    await this.updateProxyRules();

    return new Promise((resolve, reject) => {
      this.server = this.app.listen(this.port, () => {
        console.log(`代理服务器启动成功，端口: ${this.port}`);
        this.setStatus(PROXY_SERVER_STATUS.RUNNING);

        this.restartAttempts = 0;
        this.startHealthCheck();

        resolve(true);
      });

      this.server.on('error', (error) => {
        console.log('代理服务器启动失败', error);
        this.setStatus(PROXY_SERVER_STATUS.ERROR);
        reject(error);
      });
    });
  }

  /** 重启代理服务器 */
  private async restart() {
    this.setStatus(PROXY_SERVER_STATUS.RESTARTING);
    console.log('正在重启代理服务器...');
    
    try {
      await this.stop();
      await this.start();

      vscode.window.showInformationMessage('代理服务器重启成功');
    } catch (error: any) {
      this.setStatus(PROXY_SERVER_STATUS.ERROR);
      console.error('代理服务器重启失败', error);
      vscode.window.showErrorMessage(`代理服务器重启失败，请检查配置或手动重启插件: ${error.message}`);
    }
  }

  /** 停止代理服务器 */
  public stop() {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
    }
    this.healthCheckInterval = null;

    return new Promise<void>((resolve, reject) => {
      if (!this.server) {
        this.setStatus(PROXY_SERVER_STATUS.STOPPED);
        resolve();
        return;
      }
      this.server.close((err) => {
        if (err) {
          console.error('代理服务器关闭失败:', err);
          reject(err);
        } else {
          console.log('代理服务器已停止');
          this.server = null;
          this.setStatus(PROXY_SERVER_STATUS.STOPPED);
          resolve();
        }
      });
    });
  }


  /** 健康检查 */
  private startHealthCheck() {
    const HEALTH_CHECK_INTERVAL = 30000; // 30秒

    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
    }

    this.healthCheckInterval = setInterval(() => {
      this.checkHealth();
    }, HEALTH_CHECK_INTERVAL);
  }

  private checkHealth() {
    if (this.status !== PROXY_SERVER_STATUS.RUNNING || !this.server) {
      console.log(`健康检查: 服务状态异常 - ${this.status} 重试重启...`);
      this.handleUnhealthyServer();
      return;
    }

    // 发送内部健康检查请求
    http.get({
      host: 'localhost',
      port: this.port,
      path: '/__health',
      timeout: 5000,
    }, (res) => {
      if (res.statusCode === 200) {
        this.restartAttempts = 0;
        console.log('健康检查: 服务正常运行');
      } else {
        console.log(`健康检查: 服务响应异常 - 状态码 ${res.statusCode}`);
        this.handleUnhealthyServer();
      }
    }).on('error', (err) => {
      console.log('健康检查: 请求失败', err);
      this.handleUnhealthyServer();
    });
  }
  
  /** 处理不健康的服务器状态 */
  private async handleUnhealthyServer() {
    if (this.restartAttempts >= this.MAX_RESTART_ATTEMPTS) {
      console.log(`已达到最大重启尝试次数(${this.MAX_RESTART_ATTEMPTS})，停止重试`);
      this.setStatus(PROXY_SERVER_STATUS.ERROR);

      vscode.window.showErrorMessage('代理服务器多次重启失败，请检查配置或手动重启插件', '重试')
        .then((selection) => {
          if (selection === '重试') {
            this.restartAttempts = 0;
            this.restart().catch(err => {
              console.log('手动重启失败', err);
            });
          }
        });

      return;
    }

    this.restartAttempts++;
    console.log(`尝试重启服务器 (${this.restartAttempts}/${this.MAX_RESTART_ATTEMPTS})`);

    try {
      await this.restart();
    } catch(error) {
      setTimeout(() => {
        if (this.status !== PROXY_SERVER_STATUS.RUNNING) {
          this.handleUnhealthyServer();
        }
      }, 5000); // 5秒后重试
    }
  }

  private setStatus(status: PROXY_SERVER_STATUS) {
    if (this.status === status) {
      return;
    }

    this.status = status;
    // TODO 状态变更通知
    console.log(`代理服务器状态变更: ${status}`);
  }

  /** 更新代理规则 切换环境时需要强制更新 */
  private async updateProxyRules(force: boolean = false) {
    const proxyRules = this.configManager.getProxyRules();

    if (!force && isEqual(proxyRules, this.proxyRules)) {
      console.log('代理规则未发生变化');
      return;
    }
    
    // 移除中间件
    this.proxyMiddlewares.forEach((middleware) => {
      this.app._router.stack = this.app._router.stack.filter((item: any) => item.handle !== middleware);
    });
    this.proxyMiddlewares.clear();

    console.log('代理规则发生变化');
    this.proxyRules = proxyRules;

    for (const [path, rule] of Object.entries(this.proxyRules)) {
      this.setupProxyForPath(path, rule);
    }
    console.log('已更新代理规则');
  }

  private async setupProxyForPath(path: string, rule: ProxyRule) {
    const options: Options = {
      target: rule.target,
      pathRewrite: rule.pathRewrite,
      changeOrigin: rule.changeOrigin ?? true,
      secure: rule.secure ?? true,
      router: (req: any) => {
        const useMock = req.headers['x-use-mock'] === 'true';

        if (!useMock) {
          return rule.target;
        }

        const apiConfig = this.configManager.getApiPlatformConfigByUrl(req.url);

        if (apiConfig?.mockBaseUrl) {
          return apiConfig.mockBaseUrl;
        } 
        
        vscode.window.showErrorMessage('代理服务器未配置Mock基础URL, 接口转发到真实环境');
        return rule.target;
      },
    };
 
    const proxyMiddleware = createProxyMiddleware(options);
    this.proxyMiddlewares.set(path, proxyMiddleware);

    this.app.use(path, proxyMiddleware);
    console.log(`已为路径 ${path} 设置代理，目标: ${rule.target}`);
  }

  public dispose() {
    this._disposables.forEach(disposable => disposable.dispose());
    this._disposables.length = 0;
    
    // 确保服务器被关闭
    this.stop();
    console.log('ProxyServer 已被释放');
  }
}
