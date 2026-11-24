/**
 * Agent 供应商配置的共享纯数据/纯函数层。
 *
 * 这里不持有 React 状态、不读写存储、不发请求、不打印日志。API key 只作为单次函数入参，
 * 仅在有意的返回值（AgentConfig／测试请求头）里短暂出现；调用方不得把该返回值序列化进纯状态。
 *
 * 运行时映射与现有 sidecar 的 vv-custom 规则对齐：
 *   · Anthropic 预设走 Claude Code 原生协议，model 不加前缀、baseUrl 不带 /v1；
 *   · 其余预设与 custom 走 opencode，model 必须写成 vv-custom/<modelId>，baseUrl 为
 *     OpenAI-compatible baseURL；sidecar 见到 key/baseUrl 会建立同名 vv-custom provider。
 */
import type { AgentBackend, AgentConfig } from '../lib/host/agentHost';

export const CUSTOM_PROVIDER_ID = 'custom' as const;

export type BuiltInAgentProviderId =
  | 'anthropic'
  | 'openai'
  | 'deepseek'
  | 'moonshot'
  | 'zhipu'
  | 'siliconflow'
  | 'gemini';

export type AgentProviderId = BuiltInAgentProviderId | typeof CUSTOM_PROVIDER_ID;
export type AgentProviderProtocol = 'anthropic' | 'openai-compatible';
export type AgentProviderBackend = Extract<AgentBackend, 'claude' | 'opencode'>;

export interface AgentProviderModel {
  readonly id: string;
  readonly label: string;
}

export interface AgentProvider {
  readonly id: AgentProviderId;
  readonly label: string;
  /** 规范的 base URL；custom 留空，由用户填写。 */
  readonly baseUrl: string;
  /** 基础建议名单；模型输入框必须允许名单外的任意合法模型名。 */
  readonly models: readonly AgentProviderModel[];
  readonly protocol: AgentProviderProtocol;
  readonly defaultBackend: AgentProviderBackend;
  readonly keyUrl?: string;
  readonly docsUrl?: string;
}

/** 单次表单输入。apiKey 是瞬态秘密，不是共享供应商状态。 */
export interface AgentProviderForm {
  readonly providerId: string;
  readonly baseUrl: string;
  readonly modelId: string;
  readonly apiKey: string;
}

export type AgentProviderField = 'providerId' | 'baseUrl' | 'modelId' | 'apiKey' | 'backend';
export type AgentProviderErrors = Partial<Record<AgentProviderField, string>>;

export interface AgentProviderValidation {
  readonly ok: boolean;
  readonly errors: AgentProviderErrors;
}

export interface ResolvedAgentProviderConfig {
  readonly providerId: AgentProviderId;
  readonly backend: AgentProviderBackend;
  readonly protocol: AgentProviderProtocol;
  /** 不含 vv-custom/ 前缀的模型名。 */
  readonly modelId: string;
  readonly config: AgentConfig;
}

export interface ResolveAgentProviderOptions {
  /** 空密钥的保存语义：preserve 省略字段以继承，clear 显式写 null。 */
  readonly emptyApiKey?: 'preserve' | 'clear';
}

/** 供 IO 层立即 fetch 的纯请求描述；本模块不发请求。 */
export interface AgentConnectionTestRequest {
  readonly providerId: AgentProviderId;
  readonly backend: AgentProviderBackend;
  readonly modelId: string;
  readonly url: string;
  readonly method: 'GET';
  /** 含凭据的瞬态请求头：⛔ 写状态、⛔ 打日志、⛔ 上报。 */
  readonly headers: Readonly<Record<string, string>>;
}

const ERRORS = {
  provider: '请选择有效的供应商',
  baseUrl: '接口地址必须是完整的 HTTP(S) base URL，且不能带账号、查询参数或片段',
  model: '请输入有效的模型 ID',
  apiKey: '请输入有效的 API key',
  claudeProtocol: '仅 Anthropic 预设支持 Claude Code 原生协议',
  opencodeProtocol: 'Anthropic 预设需使用 Claude Code 原生协议',
  backend: '供应商配置只支持 claude 或 opencode 后端',
} as const;

/** 错误文案只含字段名/固定提示，绝不回显 URL、模型名或 key。 */
export class AgentProviderValidationError extends Error {
  readonly errors: AgentProviderErrors;

  constructor(errors: AgentProviderErrors) {
    super(`供应商配置无效：${Object.keys(errors).join('、')}`);
    this.name = 'AgentProviderValidationError';
    this.errors = Object.freeze({ ...errors });
  }
}

function freezeProvider(provider: AgentProvider): AgentProvider {
  return Object.freeze({
    ...provider,
    models: Object.freeze(provider.models.map((model) => Object.freeze({ ...model }))),
  });
}

const PROVIDERS: readonly AgentProvider[] = Object.freeze([
  freezeProvider({
    id: 'anthropic',
    label: 'Anthropic',
    baseUrl: 'https://api.anthropic.com',
    protocol: 'anthropic',
    defaultBackend: 'claude',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    docsUrl: 'https://docs.anthropic.com/',
    models: [
      { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5' },
      { id: 'claude-opus-4-1', label: 'Claude Opus 4.1' },
      { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5' },
    ],
  }),
  freezeProvider({
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    protocol: 'openai-compatible',
    defaultBackend: 'opencode',
    keyUrl: 'https://platform.openai.com/api-keys',
    docsUrl: 'https://platform.openai.com/docs',
    models: [
      { id: 'gpt-4.1', label: 'GPT-4.1' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini' },
      { id: 'o3-mini', label: 'o3-mini' },
    ],
  }),
  freezeProvider({
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    protocol: 'openai-compatible',
    defaultBackend: 'opencode',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    docsUrl: 'https://api-docs.deepseek.com/',
    models: [
      { id: 'deepseek-chat', label: 'DeepSeek Chat' },
      { id: 'deepseek-reasoner', label: 'DeepSeek Reasoner' },
    ],
  }),
  freezeProvider({
    id: 'moonshot',
    label: 'Moonshot（月之暗面）',
    baseUrl: 'https://api.moonshot.cn/v1',
    protocol: 'openai-compatible',
    defaultBackend: 'opencode',
    keyUrl: 'https://platform.moonshot.cn/console/api-keys',
    docsUrl: 'https://platform.moonshot.cn/docs',
    models: [
      { id: 'moonshot-v1-8k', label: 'Moonshot v1 8K' },
      { id: 'moonshot-v1-32k', label: 'Moonshot v1 32K' },
      { id: 'moonshot-v1-128k', label: 'Moonshot v1 128K' },
    ],
  }),
  freezeProvider({
    id: 'zhipu',
    label: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    protocol: 'openai-compatible',
    defaultBackend: 'opencode',
    keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys',
    docsUrl: 'https://docs.bigmodel.cn/',
    models: [
      { id: 'glm-4.5', label: 'GLM-4.5' },
      { id: 'glm-4.5-air', label: 'GLM-4.5 Air' },
      { id: 'glm-4-flash', label: 'GLM-4 Flash' },
    ],
  }),
  freezeProvider({
    id: 'siliconflow',
    label: 'SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    protocol: 'openai-compatible',
    defaultBackend: 'opencode',
    keyUrl: 'https://cloud.siliconflow.cn/account/ak',
    docsUrl: 'https://docs.siliconflow.cn/',
    models: [
      { id: 'deepseek-ai/DeepSeek-V3', label: 'DeepSeek V3' },
      { id: 'Qwen/Qwen3-235B-A22B', label: 'Qwen3 235B A22B' },
    ],
  }),
  freezeProvider({
    id: 'gemini',
    label: 'Gemini（OpenAI compatible）',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    protocol: 'openai-compatible',
    defaultBackend: 'opencode',
    keyUrl: 'https://aistudio.google.com/apikey',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/openai',
    models: [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
    ],
  }),
  freezeProvider({
    id: CUSTOM_PROVIDER_ID,
    label: '自定义（OpenAI compatible）',
    baseUrl: '',
    protocol: 'openai-compatible',
    defaultBackend: 'opencode',
    models: [],
  }),
]);

/** 冻结目录；不要在这里或周边状态里保存 key。 */
export const AGENT_PROVIDERS = PROVIDERS;
const PROVIDER_BY_ID = new Map<string, AgentProvider>(PROVIDERS.map((provider) => [provider.id, provider]));

export function getAgentProvider(providerId: string): AgentProvider | undefined {
  return PROVIDER_BY_ID.get(providerId);
}

export function isAgentProviderId(providerId: string): providerId is AgentProviderId {
  return PROVIDER_BY_ID.has(providerId);
}

function requireProvider(providerId: string): AgentProvider {
  const provider = getAgentProvider(providerId);
  if (!provider) throw new AgentProviderValidationError({ providerId: ERRORS.provider });
  return provider;
}

function hasControlChars(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/** 去掉调用方可能误粘的完整 API 路由，只保留 base URL。 */
function stripApiRoute(pathname: string): string {
  let path = pathname.replace(/\/+$/, '').replace(/\/{2,}/g, '/');
  while (path) {
    const lower = path.toLowerCase();
    const suffix = ['/chat/completions', '/messages', '/models'].find((item) => lower.endsWith(item));
    if (!suffix) break;
    path = path.slice(0, -suffix.length).replace(/\/+$/, '');
  }
  return path;
}

/**
 * 规范化 base URL。
 *   · 仅允许 HTTP(S)，拒绝 URL 内嵌账号、query、fragment，避免 key 藏进地址；
 *   · OpenAI-compatible 的官方 /v1 路径补齐，重复末尾 /v1 只保留一个；
 *   · Anthropic 原生 base URL 去掉末尾 /v1（Claude/SDK 自己拼 /v1/messages）；
 *   · custom 的裸 origin 默认补 /v1；显式网关路径原样保留，不擅自改写。
 */
export function normalizeBaseUrl(value: string, providerId: AgentProviderId | string): string {
  const provider = requireProvider(providerId);
  const raw = String(value ?? '').trim();
  if (!raw || hasControlChars(raw)) {
    throw new AgentProviderValidationError({ baseUrl: ERRORS.baseUrl });
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new AgentProviderValidationError({ baseUrl: ERRORS.baseUrl });
  }
  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:')
    || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new AgentProviderValidationError({ baseUrl: ERRORS.baseUrl });
  }

  let pathname = stripApiRoute(parsed.pathname);
  if (provider.protocol === 'anthropic') {
    pathname = pathname.replace(/(?:\/v1)+$/i, '');
  } else {
    pathname = pathname.replace(/(?:\/v1)+$/i, '/v1');
    if (!pathname) {
      pathname = provider.id === CUSTOM_PROVIDER_ID
        ? '/v1'
        : stripApiRoute(new URL(provider.baseUrl).pathname);
    }
  }
  return `${parsed.origin}${pathname}`;
}

/** 模型名可手工输入；只做结构校验，不要求命中静态建议名单。 */
export function normalizeModelId(value: string, allowEmpty = false): string {
  let modelId = String(value ?? '').trim();
  if (modelId.startsWith('vv-custom/')) modelId = modelId.slice('vv-custom/'.length).trim();
  if (!modelId) {
    // 自定义模式空模型＝合法（宿主侧 vv-custom/default 兜底同尺）；其余形制⛔ 放过空值。
    if (allowEmpty) return '';
    throw new AgentProviderValidationError({ modelId: ERRORS.model });
  }
  if (modelId.startsWith('/') || modelId.endsWith('/')
    || /\s/.test(modelId) || hasControlChars(modelId)) {
    throw new AgentProviderValidationError({ modelId: ERRORS.model });
  }
  return modelId;
}

function normalizeApiKey(value: string): string {
  const apiKey = String(value ?? '').trim();
  if (!apiKey || /\s/.test(apiKey) || hasControlChars(apiKey)) {
    throw new AgentProviderValidationError({ apiKey: ERRORS.apiKey });
  }
  return apiKey;
}

export function validateAgentProviderForm(form: AgentProviderForm): AgentProviderValidation {
  const errors: AgentProviderErrors = {};
  let provider: AgentProvider | undefined;
  try {
    // 2026-11-23 主控接手：手填了 url 却没点供应商＝自定义模式——测试/保存腿照走，
    // 旧形先卡「请选择有效的供应商」＝把「自定义模型」这条路堵死（主控清单第④项的反面）。
    provider = requireProvider(String(form?.providerId ?? '').trim() || (String(form?.baseUrl ?? '').trim() ? CUSTOM_PROVIDER_ID : ''));
  } catch (error) {
    if (error instanceof AgentProviderValidationError) Object.assign(errors, error.errors);
    else errors.providerId = ERRORS.provider;
  }
  try {
    normalizeBaseUrl(form?.baseUrl, provider?.id ?? CUSTOM_PROVIDER_ID);
  } catch (error) {
    if (error instanceof AgentProviderValidationError) Object.assign(errors, error.errors);
    else errors.baseUrl = ERRORS.baseUrl;
  }
  try { normalizeModelId(form?.modelId, provider?.id === CUSTOM_PROVIDER_ID); } catch (error) {
    if (error instanceof AgentProviderValidationError) Object.assign(errors, error.errors);
    else errors.modelId = ERRORS.model;
  }
  try { normalizeApiKey(form?.apiKey); } catch (error) {
    if (error instanceof AgentProviderValidationError) Object.assign(errors, error.errors);
    else errors.apiKey = ERRORS.apiKey;
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

function validatedParts(form: AgentProviderForm, options?: ResolveAgentProviderOptions): {
  provider: AgentProvider;
  baseUrl: string;
  modelId: string;
  apiKey: string;
} {
  const validation = validateAgentProviderForm(form);
  const errors = { ...validation.errors };
  if (options?.emptyApiKey && !String(form.apiKey ?? '').trim()) delete errors.apiKey;
  if (Object.keys(errors).length) throw new AgentProviderValidationError(errors);
  const provider = requireProvider(String(form.providerId ?? '').trim() || (String(form.baseUrl ?? '').trim() ? CUSTOM_PROVIDER_ID : ''));
  return {
    provider,
    baseUrl: normalizeBaseUrl(form.baseUrl, provider.id),
    modelId: normalizeModelId(form.modelId, provider.id === CUSTOM_PROVIDER_ID),
    apiKey: options?.emptyApiKey && !String(form.apiKey ?? '').trim() ? '' : normalizeApiKey(form.apiKey),
  };
}

/**
 * 表单 → AgentConfig 的唯一映射。省略 backend 时按供应商默认路由。
 * Anthropic 强制保留 claude 原生；其他供应商强制走 opencode vv-custom。
 */
export function resolveAgentProviderConfig(
  form: AgentProviderForm,
  backend?: AgentProviderBackend,
  options?: ResolveAgentProviderOptions,
): ResolvedAgentProviderConfig {
  const { provider, baseUrl, modelId, apiKey } = validatedParts(form, options);
  const resolvedBackend = backend ?? provider.defaultBackend;
  if (resolvedBackend !== 'claude' && resolvedBackend !== 'opencode') {
    throw new AgentProviderValidationError({ backend: ERRORS.backend });
  }
  if (resolvedBackend === 'claude' && provider.protocol !== 'anthropic') {
    throw new AgentProviderValidationError({ backend: ERRORS.claudeProtocol });
  }
  if (resolvedBackend === 'opencode' && provider.protocol === 'anthropic') {
    throw new AgentProviderValidationError({ backend: ERRORS.opencodeProtocol });
  }

  const config: AgentConfig = {
    model: resolvedBackend === 'opencode' ? `vv-custom/${modelId}` : modelId,
    ...(apiKey ? { apiKey } : options?.emptyApiKey === 'clear' ? { apiKey: null } : {}),
    baseUrl,
  };
  return { providerId: provider.id, backend: resolvedBackend, protocol: provider.protocol, modelId, config };
}

/**
 * 测试连接的纯输入：GET models，无推理请求、无 token 限额、无费用。
 * IO 层拿返回值直接 fetch 即可；key 只存在于 headers，禁止记录该对象。
 */
export function buildAgentConnectionTest(
  form: AgentProviderForm,
  backend?: AgentProviderBackend,
): AgentConnectionTestRequest {
  const resolved = resolveAgentProviderConfig(form, backend);
  const baseUrl = resolved.config.baseUrl!;
  const headers: Record<string, string> = resolved.protocol === 'anthropic'
    ? { accept: 'application/json', 'x-api-key': resolved.config.apiKey!, 'anthropic-version': '2023-06-01' }
    : { accept: 'application/json', authorization: `Bearer ${resolved.config.apiKey!}` };
  return {
    providerId: resolved.providerId,
    backend: resolved.backend,
    modelId: resolved.modelId,
    method: 'GET',
    url: `${baseUrl}${resolved.protocol === 'anthropic' ? '/v1/models' : '/models'}`,
    headers: Object.freeze(headers),
  };
}
