import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExportedMessageRepository } from '@assistant-ui/react';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  storage: {
    scopeId: 'local-source',
    getSessionBinding: vi.fn(),
    listThreads: vi.fn(),
    forkThread: vi.fn(),
    deleteThread: vi.fn(),
  },
}));

vi.mock('../../src/lib/host/desktop', () => ({ desktopInvoke: mocks.invoke }));
vi.mock('../../src/app/threadStore', () => ({ aiThreadStorage: mocks.storage }));

import { deleteCurrentThread, forkCurrentThread } from '../../src/app/threadMutations';

const repo = { headId: 'a1', messages: [] } as unknown as ExportedMessageRepository;
const binding = { localThreadId: 'local-source', sessionMode: 'resume' as const, ocSessionId: 'ses-source' };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.storage.scopeId = 'local-source';
  mocks.storage.getSessionBinding.mockResolvedValue(binding);
  mocks.storage.listThreads.mockResolvedValue({
    activeId: 'local-source',
    threads: [{ id: 'local-source' }, { id: 'local-other' }],
  });
  mocks.storage.forkThread.mockResolvedValue({ ok: true, localThreadId: 'local-fork', repo });
  mocks.storage.deleteThread.mockResolvedValue({ ok: true, nextActiveId: 'local-other' });
  mocks.invoke.mockResolvedValue({ ok: true, newOcSessionId: 'ses-fork' });
});

describe('整会话 Fork/Delete 面板编排', () => {
  it('fork 先拿真实后端新 id，再克隆本地历史', async () => {
    const calls: string[] = [];
    mocks.invoke.mockImplementation(async () => {
      calls.push('backend-fork');
      return { ok: true, newOcSessionId: 'ses-fork', userMessageCount: 2 };
    });
    mocks.storage.forkThread.mockImplementation(async () => {
      calls.push('local-fork');
      return { ok: true, localThreadId: 'local-fork', repo };
    });
    const out = await forkCurrentThread('D:/repo');
    expect(out).toEqual({ ok: true, value: { localThreadId: 'local-fork', repo } });
    expect(calls).toEqual(['backend-fork', 'local-fork']);
    expect(mocks.storage.forkThread).toHaveBeenCalledWith('local-source', binding, 'ses-fork');
    expect(mocks.invoke.mock.calls[0]?.[0]).toBe('agent_oc_fork_thread');
  });

  it('后端分叉失败时不碰本地，也不删除源会话', async () => {
    mocks.invoke.mockResolvedValue({ ok: false, message: 'fork HTTP 500' });
    const out = await forkCurrentThread('D:/repo');
    expect(out).toEqual({ ok: false, message: 'fork HTTP 500' });
    expect(mocks.storage.forkThread).not.toHaveBeenCalled();
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
  });

  it('检查点复制失败但已建立新会话时，补偿删除新会话', async () => {
    mocks.invoke
      .mockResolvedValueOnce({ ok: false, newOcSessionId: 'ses-fork', message: '检查点复制失败' })
      .mockResolvedValueOnce({ ok: true });
    const out = await forkCurrentThread('D:/repo');
    expect(out).toEqual({ ok: false, message: '检查点复制失败' });
    expect(mocks.storage.forkThread).not.toHaveBeenCalled();
    expect(mocks.invoke.mock.calls[1]?.[0]).toBe('agent_oc_delete_thread');
    expect(mocks.invoke.mock.calls[1]?.[1]).toMatchObject({ ocSessionId: 'ses-fork' });
  });

  it('本地分叉落盘失败时补偿新会话，源线程不变', async () => {
    mocks.storage.forkThread.mockResolvedValue({ ok: false, reason: 'persist' });
    mocks.invoke
      .mockResolvedValueOnce({ ok: true, newOcSessionId: 'ses-fork' })
      .mockResolvedValueOnce({ ok: true });
    const out = await forkCurrentThread('D:/repo');
    expect(out.ok).toBe(false);
    expect(mocks.invoke.mock.calls[1]?.[1]).toMatchObject({ ocSessionId: 'ses-fork' });
    expect(mocks.storage.scopeId).toBe('local-source');
  });

  it('补偿删除失败时保留原失败与孤儿会话线索', async () => {
    mocks.storage.forkThread.mockResolvedValue({ ok: false, reason: 'persist' });
    mocks.invoke
      .mockResolvedValueOnce({ ok: true, newOcSessionId: 'ses-fork' })
      .mockResolvedValueOnce({ ok: false, message: 'cleanup HTTP 500' });
    const out = await forkCurrentThread('D:/repo');
    expect(out).toMatchObject({ ok: false });
    if (!out.ok) {
      expect(out.message).toContain('本地会话名单写入失败');
      expect(out.message).toContain('cleanup HTTP 500');
    }
  });

  it('绑定会话先删后端，200 或 404 落定后才删本地', async () => {
    for (const backend of [{ ok: true }, { ok: true, alreadyMissing: true }]) {
      const calls: string[] = [];
      mocks.invoke.mockImplementation(async () => {
        calls.push('backend-delete');
        return backend;
      });
      mocks.storage.deleteThread.mockImplementation(async () => {
        calls.push('local-delete');
        return { ok: true, nextActiveId: 'local-other' };
      });
      const out = await deleteCurrentThread('D:/repo');
      expect(out.ok).toBe(true);
      expect(calls).toEqual(['backend-delete', 'local-delete']);
    }
  });

  it('最后一颗线程在调用后端之前就被拒绝', async () => {
    mocks.storage.listThreads.mockResolvedValue({ activeId: 'local-source', threads: [{ id: 'local-source' }] });
    const out = await deleteCurrentThread('D:/repo');
    expect(out).toEqual({ ok: false, message: '禁止删除最后一个会话。' });
    expect(mocks.invoke).not.toHaveBeenCalled();
    expect(mocks.storage.deleteThread).not.toHaveBeenCalled();
  });

  it('后端删除失败不删本地', async () => {
    mocks.invoke.mockResolvedValue({ ok: false, message: 'delete HTTP 500' });
    expect(await deleteCurrentThread('D:/repo')).toEqual({ ok: false, message: 'delete HTTP 500' });
    expect(mocks.storage.deleteThread).not.toHaveBeenCalled();
  });

  it('后端已删但本地名单写失败时明确提示可重试收尾', async () => {
    mocks.storage.deleteThread.mockResolvedValue({ ok: false, reason: 'persist' });
    const out = await deleteCurrentThread('D:/repo');
    expect(out).toMatchObject({ ok: false });
    if (!out.ok) expect(out.message).toContain('再次确认删除即可重试本地收尾');
  });

  it('未绑定会话只删本地，不伪造后端删除', async () => {
    mocks.storage.getSessionBinding.mockResolvedValue({ localThreadId: 'local-source', sessionMode: 'latest' });
    const out = await deleteCurrentThread('D:/repo');
    expect(out.ok).toBe(true);
    expect(mocks.invoke).not.toHaveBeenCalled();
    expect(mocks.storage.deleteThread).toHaveBeenCalledWith('local-source', {
      localThreadId: 'local-source', sessionMode: 'latest',
    });
  });

  it('检查点清理失败不伪装成后端未删，本地删除仍继续', async () => {
    mocks.invoke.mockResolvedValue({ ok: true, message: '检查点清理失败' });
    const out = await deleteCurrentThread('D:/repo');
    expect(out).toEqual({ ok: true, value: 'local-other', warning: '检查点清理失败' });
    expect(mocks.storage.deleteThread).toHaveBeenCalledTimes(1);
  });
});
