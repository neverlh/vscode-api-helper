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
  environments: EnvironmentsConfig;
  apifox: ApifoxConfig
  proxyServerPort?: number;
}