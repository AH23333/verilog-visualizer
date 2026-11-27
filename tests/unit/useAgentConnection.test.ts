import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentConfig } from '../../src/lib/host/agentHost';
import type { AgentReadout } from '../../src/lib/host/desktop';

const mocks = vi.hoisted(() => ({
  setDraft: vi.fn(),
  configure: vi.fn(async () => {}),
  refresh: vi.fn(),
}));

vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof import('react')>(),
  useState: (initial: unknown) => [typeof initial === 'function' ? initial() : initial, mocks.setDraft],
  useEffect: () => {},
  useMemo: <T,>(factory: () => T) => factory(),
  useCallback: <T,>(callback: T) => callback,
}));

vi.mock('../../src/lib/host/agentHost', () => ({
  getAgentHost: () => ({
    configure: mocks.configure,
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
