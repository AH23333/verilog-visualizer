import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../i18n';
import { getAgentHost, onAgentConfigChanged } from '../lib/host/agentHost';
import type { AgentReadout } from '../lib/host/desktop';
import {
  AGENT_PROVIDERS,
  AgentProviderValidationError,
  getAgentProvider,
  normalizeBaseUrl,
  resolveAgentProviderConfig,
  type AgentProvider,
} from './agentProviders';
import type { AgentConnectionDraft } from './AgentConnectionConfig';

interface UseAgentConnectionArgs {
  agent: AgentReadout | null;
  refresh(): Promise<void> | void;
}

const CONNECTION_PROVIDERS = AGENT_PROVIDERS.map((provider) => ({
  id: provider.id,
  label: provider.label,
  url: provider.baseUrl,
  custom: provider.id === 'custom',
  models: provider.models,
  description: provider.docsUrl,
}));

type AgentKeyFacts = Pick<AgentReadout, 'backend' | 'baseUrl' | 'apiKeyPresent'>;

function currentProvider(agent: AgentKeyFacts | null): AgentProvider | undefined {
  if (agent?.backend === 'claude') return getAgentProvider('anthropic');
  if (agent?.backend !== 'opencode' || !agent.baseUrl) return undefined;
  const matched = AGENT_PROVIDERS.find((provider) => {
    if (provider.id === 'custom') return false;
    try {
      return normalizeBaseUrl(provider.baseUrl, provider.id) === normalizeBaseUrl(agent.baseUrl!, provider.id);
    } catch {
      return false;
    }
  });
  return matched ?? getAgentProvider('custom');
}

function canPreserveApiKey(agent: AgentKeyFacts | null, providerId: string, baseUrl: string): boolean {
  if (!agent?.apiKeyPresent) return false;
  const selectedProvider = getAgentProvider(providerId);
  if (!selectedProvider) return false;
  const activeProvider = currentProvider(agent);
  if (agent.backend !== selectedProvider.defaultBackend || activeProvider?.id !== selectedProvider.id) return false;
  try {
    return normalizeBaseUrl(agent.baseUrl ?? '', selectedProvider.id)
      === normalizeBaseUrl(baseUrl, selectedProvider.id);
  } catch {
    return false;
  }
}

function draftFromAgent(agent: AgentReadout | null): AgentConnectionDraft {
  const provider = currentProvider(agent);
  const custom = agent?.backend === 'opencode' && !!agent.baseUrl && !provider;
  return {
    providerId: provider?.id ?? (custom ? 'custom' : ''),
    baseUrl: agent?.baseUrl ?? '',
    apiKey: null,
    model: (agent?.model ?? '').replace(/^vv-custom\//, ''),
  };
}

function validationMessage(error: unknown): string {
  if (error instanceof AgentProviderValidationError) {
    return Object.values(error.errors)[0] ?? error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

/** opencode 没有 Claude 的六档语义；只把明确选择的默认/完全访问送到同一配置合并面。 */
export async function configureOpencodePermission(mode: string): Promise<void> {
  if (mode !== 'default' && mode !== 'bypassPermissions') {
    throw new Error(t('未知权限（{mode}）', { mode }));
  }
  await (await getAgentHost()).configure('opencode', { permissionMode: mode });
}

export function useAgentConnection({ agent, refresh }: UseAgentConnectionArgs) {
  const [draft, setDraft] = useState<AgentConnectionDraft>(() => draftFromAgent(agent));
  // 依赖只认会改变草稿语义的四个标量；agent 对象每次轮询都可能换身份，
  // 直接进依赖＝用户正在填的草稿被无关刷新打回。ref 只负责让 effect 拿到“当下这一份”。
  const agentRef = useRef(agent);
  agentRef.current = agent;
  useEffect(() => { setDraft(draftFromAgent(agentRef.current)); }, [agent?.backend, agent?.baseUrl, agent?.model, agent?.apiKeyPresent]);
  useEffect(() => onAgentConfigChanged(() => {
    void Promise.resolve().then(refresh).catch(() => {});
  }), [refresh]);

  const agentBackend = agent?.backend;
  const agentBaseUrl = agent?.baseUrl;
  const agentApiKeyPresent = agent?.apiKeyPresent;
  const apiKeyPresent = useMemo(
    // 只把真正参与判断的三项摘出来喂进去：整对象进 hook 会让轮询换身份时白重算。
    () => canPreserveApiKey(
      agentBackend === undefined ? null : { backend: agentBackend, baseUrl: agentBaseUrl, apiKeyPresent: !!agentApiKeyPresent },
      draft.providerId,
      draft.baseUrl,
    ),
    [agentApiKeyPresent, agentBackend, agentBaseUrl, draft.providerId, draft.baseUrl],
  );

  const resolveDraft = useCallback((value: AgentConnectionDraft) => {
    if (value.apiKey === null && !canPreserveApiKey(agent, value.providerId, value.baseUrl)) throw new Error(t('请先填写 API key'));
    if (value.apiKey === '') throw new Error(t('请先填写 API key'));
    try {
      return resolveAgentProviderConfig({
        providerId: value.providerId,
        baseUrl: value.baseUrl,
        modelId: value.model,
        apiKey: value.apiKey ?? '',
      }, undefined, value.apiKey === null ? { emptyApiKey: 'preserve' } : undefined);
    } catch (error) {
      throw new Error(validationMessage(error), { cause: error });
    }
  }, [agent]);

  const test = useCallback(async (value: AgentConnectionDraft): Promise<string> => {
    const resolved = resolveDraft(value);
    const result = await (await getAgentHost()).testConnection(resolved.backend, resolved.config);
    if (!result.ok) throw new Error(result.message || t('连接测试失败'));
    return result.message || t('连接可用');
  }, [resolveDraft]);

  const save = useCallback(async (value: AgentConnectionDraft): Promise<string> => {
    let resolved: ReturnType<typeof resolveAgentProviderConfig>;
    if (value.apiKey === null && !canPreserveApiKey(agent, value.providerId, value.baseUrl)) throw new Error(t('请先填写 API key'));
    try {
      resolved = resolveAgentProviderConfig({
        providerId: value.providerId,
        baseUrl: value.baseUrl,
        modelId: value.model,
        apiKey: value.apiKey ?? '',
      }, undefined, value.apiKey === null ? { emptyApiKey: 'preserve' } : value.apiKey === '' ? { emptyApiKey: 'clear' } : undefined);
    } catch (error) {
      throw new Error(validationMessage(error), { cause: error });
    }
    await (await getAgentHost()).configure(resolved.backend, resolved.config);
    await refresh();
    setDraft((current) => ({ ...current, apiKey: null }));
    return t('已保存并启用（下一轮生效）');
  }, [agent, refresh]);

  return { draft, setDraft, apiKeyPresent, providers: CONNECTION_PROVIDERS, test, save };
}
