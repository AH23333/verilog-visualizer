/**
 * 批②第三块：threadStore（线程持久化适配器）的尺——load 的根守卫/append-upsert/delete/
 * saveNow 穿透，逐条断言（反向自证＝摘掉任一行为对应格当场红）。
 * bridgeStatus 用 vi.mock 钉根；localStorage 用 Map 背 stub（⛔ 依赖测试环境内建）。
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

let fakeRoot = 'D:/proj';
vi.mock('../../src/lib/host/desktop', () => ({
  bridgeStatus: vi.fn(async () => ({ projectRoot: fakeRoot })),
  desktopInvoke: vi.fn(),
}));

// localStorage stub（Map 背，随案重置）
const store = new Map<string, string>();
const localStorageStub = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => { store.set(k, String(v)); },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => store.clear(),
  get length() { return store.size; },
  key: (i: number) => [...store.keys()][i] ?? null,
};
(globalThis as { localStorage?: Storage }).localStorage = localStorageStub as Storage;

import { makeThreadStorage } from '../../src/app/threadStore';
import type { ExportedMessageRepositoryItem } from '@assistant-ui/react';

const item = (id: string, role: 'user' | 'assistant', parentId: string | null): ExportedMessageRepositoryItem =>
  ({ message: { id, role, content: [], createdAt: new Date(0) } as unknown as ExportedMessageRepositoryItem['message'], parentId });

beforeEach(() => {
  store.clear();
  fakeRoot = 'D:/proj';
});

describe('threadStore（批②第三块：线程持久化）', () => {
  it('append 后可 load 回来（同根）；head 跟着最后一颗走', async () => {
    const s = makeThreadStorage();
    expect((await s.load()).messages).toEqual([]); // 空档＝空名册
    await s.append(item('u1', 'user', null));
    await s.append(item('a1', 'assistant', 'u1'));
    const repo = await s.load();
    expect(repo.messages.map((m) => m.message.id)).toEqual(['u1', 'a1']);
    expect(repo.headId).toBe('a1');
  });

  it('update 同 id 覆盖（不增生）；delete 摘 entries 并回拨 head', async () => {
    const s = makeThreadStorage();
    await s.append(item('u1', 'user', null));
    await s.append(item('a1', 'assistant', 'u1'));
    await s.append(item('u2', 'user', 'a1'));
    await s.update!(item('a1', 'assistant', 'u1'));
    expect((await s.load()).messages).toHaveLength(3);
    await s.delete!([item('u2', 'user', 'a1')]);
    const repo = await s.load();
    expect(repo.messages.map((m) => m.message.id).sort()).toEqual(['a1', 'u1']);
    expect(repo.headId).toBe('a1');
    await s.delete!([item('a1', 'assistant', 'u1')]);
    expect((await s.load()).headId).toBe('u1'); // head 被摘＝回拨到尾
  });

  it('根守卫：存档根≠当前根＝诚实清空（⛔ 拿别的工程的线程冒充）', async () => {
    const s1 = makeThreadStorage();
    await s1.append(item('u1', 'user', null));
    fakeRoot = 'D:/other';
    const s2 = makeThreadStorage();
    expect((await s2.load()).messages).toEqual([]);
  });

  it('坏档＝当没有（⛔ 一颗坏 JSON 炸面板）；saveNow 全量重写（截枝穿透）', async () => {
    store.set('vv-ai-thread', '这不是 JSON');
    const s = makeThreadStorage();
    expect((await s.load()).messages).toEqual([]);
    await s.append(item('u1', 'user', null));
    await s.append(item('a1', 'assistant', 'u1'));
    // 模拟回滚截枝后穿透写：只留 u1
    const repo = await s.load();
    s.saveNow({ headId: 'u1', messages: repo.messages.filter((m) => m.message.id === 'u1') });
    const re = await s.load();
    expect(re.messages.map((m) => m.message.id)).toEqual(['u1']);
    expect(re.headId).toBe('u1');
  });
});
