/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/host/vscodeHost', () => ({ rpc: vi.fn(async () => undefined) }));

class FakeWindow extends EventTarget {
  acquireVsCodeApi(): unknown { return {}; }
  __TAURI__?: unknown;
}

const invoke = vi.fn();
const desktopWindow = new FakeWindow();
desktopWindow.__TAURI__ = { core: { invoke } };
(globalThis as { window?: unknown }).window = desktopWindow;

import { getAgentHost, type AgentTestConnectionResult } from '../../src/lib/host/agentHost';
import { HostUnsupported } from '../../src/lib/host/host';

beforeEach(() => {
  invoke.mockReset();
  desktopWindow.__TAURI__ = { core: { invoke } };
  (globalThis as { window?: unknown }).window = desktopWindow;
});

describe('AgentHost.testConnection 桌面桥', () => {
  it('backend/config 原样交给 agent_test_connection，并只返回安全结构', async () => {
    const result: AgentTestConnectionResult = { ok: true, status: 200, message: 'ok', models: ['model-a'] };
    invoke.mockResolvedValue({ ...result, apiKey: 'must-not-pass-through' });
    const host = await getAgentHost();
    const config = { apiKey: 'secret', baseUrl: 'https://gateway.example/v1', model: 'model-a' };

    await expect(host.testConnection('opencode', config)).resolves.toEqual(result);
    expect(invoke).toHaveBeenCalledWith('agent_test_connection', { backend: 'opencode', config });
  });

  it('draft 的 null/空 key 原样交给 Rust 回退，前端不读回存储密钥', async () => {
    invoke.mockResolvedValue({ ok: true, status: 200, message: 'ok', models: ['stored-model'], apiKey: 'must-not-return' });
    const host = await getAgentHost();
    for (const apiKey of [null, '']) {
      const config = { apiKey, baseUrl: null, model: null };
      await expect(host.testConnection('claude', config)).resolves.toEqual({
        ok: true, status: 200, message: 'ok', models: ['stored-model'],
      });
      expect(invoke).toHaveBeenLastCalledWith('agent_test_connection', { backend: 'claude', config });
    }
  });

  it('缺 bridge、undefined 与非法回包都失败，不返回假成功', async () => {
    const host = await getAgentHost();
    desktopWindow.__TAURI__ = { core: {} };
    await expect(host.testConnection('claude', { apiKey: 'k', model: 'm' })).rejects.toThrow('桌面连接测试桥不可用或返回无效结果');

    desktopWindow.__TAURI__ = { core: { invoke } };
    invoke.mockResolvedValue(undefined);
    await expect(host.testConnection('claude', { apiKey: 'k', model: 'm' })).rejects.toThrow('桌面连接测试桥不可用或返回无效结果');

    invoke.mockResolvedValue({ ok: true, status: '200', apiKey: 'secret' });
    await expect(host.testConnection('claude', { apiKey: 'k', model: 'm' })).rejects.toThrow('桌面连接测试桥不可用或返回无效结果');
  });

  it('invoke 异常不把远端/桥错误原文回传', async () => {
    invoke.mockRejectedValue(new Error('secret gateway failure'));
    const host = await getAgentHost();
    await expect(host.testConnection('opencode', { apiKey: 'secret', baseUrl: 'https://gateway.example' }))
      .rejects.toThrow('桌面连接测试桥不可用或返回无效结果');
  });

  it('VS Code 扩展与 browser 明确不支持', async () => {
    const extensionWindow = new FakeWindow();
    (globalThis as { window?: unknown }).window = extensionWindow;
    const extensionHost = await getAgentHost();
    await expect(extensionHost.testConnection('claude', { apiKey: 'k', model: 'm' })).rejects.toBeInstanceOf(HostUnsupported);

    (globalThis as { window?: unknown }).window = new EventTarget();
    const browserHost = await getAgentHost();
    await expect(browserHost.testConnection('opencode', { baseUrl: 'https://example.test' })).rejects.toBeInstanceOf(HostUnsupported);
  });
});
