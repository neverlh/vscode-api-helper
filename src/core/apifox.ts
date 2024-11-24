import * as vscode from 'vscode';

import axios, { AxiosInstance } from "axios";
import { ConfigManager } from "./config-manager";
import { ApiPlatform, ApiPlatformConfig, ApiFoxApiNode } from "../types/ApiPlatform";

// TODO 下述代码混乱需要优化 然后需要考虑支持多平台的问题
export class ApifoxPlatform implements ApiPlatform, vscode.Disposable {
  private configManager: ConfigManager;
  private readonly MAX_RETRY = 3;
  private axiosInstance: AxiosInstance;
  private cookies: string = '';

  private readonly _disposables: vscode.Disposable[] = [];

  constructor(configManager: ConfigManager) {
    this.configManager = configManager;

    const apiPlatformConfig = this.configManager.getApiPlatformConfig();

    this.axiosInstance = axios.create({
      baseURL: apiPlatformConfig?.baseUrl || 'https://api.apifox.com',
      timeout: 10000,
      withCredentials: true,
    });

    this.setupRequestRetry();

    this.login();

    this.registerEvents();
  }

  private registerEvents() {
    this._disposables.push(this.configManager.onConfigChange(() => {
      this.axiosInstance.defaults.baseURL = this.configManager.getApiPlatformConfig()?.baseUrl || 'https://api.apifox.com';
      this.login();
    }));
  }

  /** 配置请求重试机制 */
  private setupRequestRetry() {
    this.axiosInstance.interceptors.response.use(undefined, async (error) => {
      if (!error.config._retry) {
        error.config._retry = 0;
      }
      
      // 只重试特定错误状态码的请求
      const shouldRetry = 
        (error.response && (error.response.status === 429 || error.response.status >= 500)) || 
        error.code === 'ECONNABORTED' || 
        error.code === 'ECONNREFUSED' ||
        error.message.includes('timeout');
      
      // 如果需要重试且未超过最大重试次数
      if (shouldRetry && error.config._retry < this.MAX_RETRY) {
        error.config._retry++;
        
        // 计算重试延迟，使用指数退避策略
        const delay = Math.pow(2, error.config._retry) * 1000;
        console.log(`请求失败，${delay}ms后重试 (${error.config._retry}/${this.MAX_RETRY})...`);
        
        // 等待一段时间后重试请求
        await new Promise(resolve => setTimeout(resolve, delay));
        return this.axiosInstance(error.config);
      }
      
      return Promise.reject(error);
    });
  }

  private async login() {
    try {
      const response = await this.axiosInstance.post('/api/v1/login?locale=zh-CN', {
        // TODO 这里需要支持配置
        account: 'neverlh@163.com',
        loginType: "EmailPassword",
        password: 'freedom1',
      });

      const setCookies = response.headers['set-cookie'];

      if (setCookies && Array.isArray(setCookies)) {
        this.cookies = setCookies.map(c => c.split(';')[0]).join(';');
      }
    } catch (error) {
      console.error('登录失败', error);
    }
  }
  
  /** 获取项目api tree list*/
  public async getProjectApiTreeList(projectId: string) {
    if (!this.cookies) {
      throw new Error(`cookies is empty`);
    }

    try {
      const response = await this.axiosInstance.get(`/api/v1/projects/${projectId}/api-tree-list?locale=zh-CN`, {headers: { Cookie: this.cookies }});
      return response.data.data as ApiFoxApiNode[];
    } catch (error) {
      console.error('获取项目api tree list失败', error);
      throw new Error(`获取项目api tree list失败: ${projectId}`);
    }
  }

  private normalizePath(path: string): string {
    return path.replace(/\{[^/]+\}/g, "{}");
  }

  private findApiByPathAndMethod(
    nodes: ApiFoxApiNode[],
    path: string,
    method: string
  ): ApiFoxApiNode["api"] | null {
    const normalizedTargetPath = this.normalizePath(path);
    const normalizedMethod = method.toLowerCase();
  
    for (const node of nodes) {
      if (node.type === "apiDetail" && node.api) {
        const normalizedApiPath = this.normalizePath(node.api.path);
        const normalizedApiMethod = node.api.method.toLowerCase();
  
        if (
          normalizedApiPath === normalizedTargetPath &&
          normalizedApiMethod === normalizedMethod
        ) {
          return node.api;
        }
      }
  
      if (node.children && node.children.length > 0) {
        const result = this.findApiByPathAndMethod(node.children, path, method);
        if (result) return result;
      }
    }
    return null;
  }
  

  public async getApiOpenApiSpec(apiUrl: string, method: string): Promise<any> {
    const apiConfig = this.configManager.getApiPlatformConfigByUrl(apiUrl);
    // TODO 这个版本支持走鉴权拿treeList 实际上可以不走鉴权 但是需要拿单个项目所有接口的openapi 这样数据量很大 性能查

    if(apiConfig) {
      const treeList = await this.getProjectApiTreeList(apiConfig.projectId);

      const apiNode = this.findApiByPathAndMethod(treeList || [], apiUrl, method);

      if (!apiNode) {
        throw new Error(`apiNode is empty: ${apiUrl}`);
      }

      return await this.getProjectOpenApiSpec(apiConfig, {
          scope: {
            type: "SELECTED_ENDPOINTS",
            selectedEndpointIds: [apiNode.id]
          } 
      });
    } else {
      throw new Error(`无法找到与URL匹配的API平台配置: ${apiUrl}`);
    }
  }

  /** 获取n项目OpenAPI规范 */
  public async getProjectsOpenApiSpecs(apiMap: ApiPlatformConfig['apiMap']){ 
    return await Promise.all(apiMap.map(async (apiInfo) => {
      const data = await this.getProjectOpenApiSpec(apiInfo);
      return {
        projectId: apiInfo.projectId,
        data,
      };
    }));
  }

  /** 获取单个项目OpenAPI规范 */
  public async getProjectOpenApiSpec(apiInfo: ApiPlatformConfig['apiMap'][number], data: any = {}) {
    const { projectId, token } = apiInfo;
    try {
      const response = await this.axiosInstance.request({
        url: `/v1/projects/${projectId}/export-openapi`,
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'X-Apifox-Api-Version': '2024-03-28'
        },
        data,
      });

      return response.data;
    } catch (error) {
      console.error(`获取项目${projectId}的OpenAPI规范失败`, error);
      return null;
    }
  }

  dispose() {
    this._disposables.forEach(disposable => disposable.dispose());
    this._disposables.length = 0;

    console.log('ApifoxPlatform 已被释放');
  }
}