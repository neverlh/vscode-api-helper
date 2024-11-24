/** 平台类型 */
export enum API_PLATFORM_TYPE {
  APIFOX = 'apifox',
}

/**
 * 平台API映射信息
 */
export interface ApiPlatformConfig {
  /** 平台名称 */
  name: API_PLATFORM_TYPE;
  /** 平台基础URL */
  baseUrl: string;
  /** 接口映射 */
  apiMap: {
    /** 接口前缀 */
    apiPrefix: string | string[];
    /** 项目ID */
    projectId: string;
    /** 平台Token */
    token: string;
    /** Mock 基础 URL */
    mockBaseUrl?: string;
  }[];
}

export interface ApiFoxApiNode {
  type: string;
  children?: ApiFoxApiNode[];
  api?: {
    id: number;
    path: string;
    method: string;
    [k: string]: any;
  };
};


export interface ApiPlatform {
  /** 获取单个接口OpenAPI规范 */
  getApiOpenApiSpec(apiUrl: string, method: string): Promise<any>;
  /** 获取单个项目OpenAPI规范 */
  getProjectOpenApiSpec(apiInfo: ApiPlatformConfig['apiMap'][number]): Promise<any>;
  /** 获取多个项目OpenAPI规范 */
  getProjectsOpenApiSpecs(apiMap: ApiPlatformConfig['apiMap']): Promise<any>;
}
