/**
 * 代理规则
 */
export interface ProxyRule {
  /** 目标地址 */
  target: string;
  /** 请求路径重写 */
  pathRewrite?: Record<string, string>;
  /** 是否改变请求的origin */
  changeOrigin?: boolean;
  /** 是否使用https */
  secure?: boolean;
}

/** 代理服务器状态 */
export enum PROXY_SERVER_STATUS {
  /** 未启动 */
  STOPPED = 'stopped',
  /** 启动中 */
  STARTING = 'starting',
  /** 运行中 */
  RUNNING = 'running',
  /** 错误 */
  ERROR = 'error',
  /** 重启 */
  RESTARTING = 'restarting',
}

/**
 * 环境配置
 */
export interface Environment {
  /** 环境名称 */
  name: string;
  /** 代理规则 */
  proxyRules: Record<string, ProxyRule>[];
}

/**
 * 所有环境配置
 */
export interface EnvironmentsConfig {
  [environmentName: string]: Record<string, ProxyRule>
}

/**
 * Apifox配置
 */
export interface ApifoxConfig {
  baseUrl: string;
  apiMap: {
    projectId: string;
    token: string;
    apiPrefix: string | string[];
  }[];
}


/** 
 * 完整配置文件结构
 */
export interface ApiHelperConfig {
  /** 环境配置 */
  environments: EnvironmentsConfig;
  apifox: ApifoxConfig
  /** 代理服务器端口 */
  proxyServerPort?: number;
}