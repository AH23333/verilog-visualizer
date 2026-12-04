import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentConfig } from '../../src/lib/host/agentHost';
import type { AgentReadout } from '../../src/lib/host/desktop';

const mocks = vi.hoisted(() => ({
  setDraft: vi.fn(),
  configure: vi.fn(async () => {}),
  testConnection: vi.fn(async () => ({ ok: true, message: '连接可用' })),
  refresh: vi.fn(),
}));

vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof import('react')>(),
  useState: (initial: unknown) => [typeof initial === 'function' ? initial() : initial, mocks.setDraft],
  useEffect: () => {},
  useMemo: <T,>(factory: () => T) => factory(),
  useCallback: <T,>(callback: T) => callback,
  useRef: <T,>(initial: T) => ({ current: initial }),
}));

vi.mock('../../src/lib/host/agentHost', () => ({
  getAgentHost: () => ({
    configure: mocks.configure,
    testConnection: mocks.testConnection,
    read: mocks.refresh,
  }),
}));

import { useAgentConnection } from '../../src/app/useAgentConnection';

const agent: AgentReadout = {
  backend: 'opencode',
  model: 'vv-custom/unit-model',
  apiKeyPresent: false,
  baseUrl: 'https://api.example.invalid/v1',
  permissionMode: null,
  rows: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.refresh.mockResolvedValue(agent);
});

describe('useAgentConnection 保存边界', () => {
  it('后端、地址与模型不变时，保存新密钥仍清空输入框明文', async () => {
    const connection = useAgentConnection({ agent, refresh: mocks.refresh });

    await connection.save({
      providerId: 'custom',
      baseUrl: agent.baseUrl ?? '',
      model: 'unit-model',
      apiKey: 'unit-secret',
    });

    expect(mocks.configure).toHaveBeenCalledWith('opencode', expect.objectContaining({
      model: 'vv-custom/unit-model',
      baseUrl: agent.baseUrl ?? '',
      apiKey: 'unit-secret',
    }) satisfies Partial<AgentConfig>);
    expect(mocks.setDraft).toHaveBeenCalledWith(expect.any(Function));
    const reset = mocks.setDraft.mock.calls[0][0] as (draft: unknown) => { apiKey: string | null };
    expect(reset({ apiKey: 'unit-secret' })).toEqual({ apiKey: null });
  });

  it('同端点保留空密钥占位，仍由宿主继承已存密钥', async () => {
    const connection = useAgentConnection({
      agent: { ...agent, apiKeyPresent: true },
      refresh: mocks.refresh,
    });

    await connection.save({
      providerId: 'custom',
      baseUrl: agent.baseUrl ?? '',
      model: 'unit-model',
      apiKey: null,
    });

    expect(mocks.configure).toHaveBeenCalledWith('opencode', {
      model: 'vv-custom/unit-model',
      baseUrl: 'https://api.example.invalid/v1',
    });
  });

  it('自定义端点变更后，保存⛔ 把旧密钥保留占位递给宿主', async () => {
    const connection = useAgentConnection({
      agent: { ...agent, apiKeyPresent: true },
      refresh: mocks.refresh,
    });

    await expect(connection.save({
      providerId: 'custom',
      baseUrl: 'https://other.example.invalid/v1',
      model: 'unit-model',
      apiKey: null,
    })).rejects.toThrow('请先填写 API key');

    expect(mocks.configure).not.toHaveBeenCalled();
  });

  it('自定义端点变更后，连接测试⛔ 把旧密钥保留占位递给宿主', async () => {
    const connection = useAgentConnection({
      agent: { ...agent, apiKeyPresent: true },
      refresh: mocks.refresh,
    });

    await expect(connection.test({
      providerId: 'custom',
      baseUrl: 'https://other.example.invalid/v1',
      model: 'unit-model',
      apiKey: null,
    })).rejects.toThrow('请先填写 API key');

    expect(mocks.testConnection).not.toHaveBeenCalled();
  });

  it('保存失败时不改写密钥草稿，方便用户就地重试', async () => {
    mocks.configure.mockRejectedValueOnce(new Error('save failed'));
    const connection = useAgentConnection({ agent, refresh: mocks.refresh });

    await expect(connection.save({
      providerId: 'custom',
      baseUrl: agent.baseUrl ?? '',
      model: 'unit-model',
      apiKey: 'unit-secret',
    })).rejects.toThrow('save failed');

    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(mocks.setDraft).not.toHaveBeenCalled();
  });
});
