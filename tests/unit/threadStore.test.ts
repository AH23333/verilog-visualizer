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

import { makeThreadStorage, subscribeAiThreadReset } from '../../src/app/threadStore';
import { bridgeStatus } from '../../src/lib/host/desktop';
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
    await s.saveNow({ headId: 'u1', messages: repo.messages.filter((m) => m.message.id === 'u1') });
    const re = await s.load();
    expect(re.messages.map((m) => m.message.id)).toEqual(['u1']);
    expect(re.headId).toBe('u1');
  });

  // ── R497 36§1：竞态两格（read 后移＋saveNow async 化） ─────────────────────────────
  it('36§1 竞态：await rootOf() 窗口内别窗的写入不被本窗 upsert 盖掉（read 后移到 await 之后）', async () => {
    // 钉一根可挂起的 bridgeStatus：本窗 append 停在 rootOf 的 await 上时，别窗（同键直写——
    // 第二颗窗口的同步 write）追加了一颗消息；放行后本窗的 upsert 必须把那颗带上——
    // 旧序「先 read 后 await」拿的是挂起前的旧档，写回＝把别窗那笔整颗盖掉（丢消息竞态）。
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    vi.mocked(bridgeStatus).mockImplementationOnce(async () => {
      await gate;
      return { shell: 'test', gatesPresent: false, bridgeListening: false, pendingApprovals: 0, projectRoot: fakeRoot };
    });
    const mine = makeThreadStorage();
    const p = mine.append(item('u1', 'user', null));
    // await 窗口内＝别窗的追加（绕过 storage 直写键——模拟第二窗的 write）
    store.set('vv-ai-thread', JSON.stringify({ root: fakeRoot, repo: { headId: 'x1', messages: [item('x1', 'user', null)] } }));
    release();
    await p;
    const repo = await mine.load();
    expect(repo.messages.map((m) => m.message.id).sort()).toEqual(['u1', 'x1']);
  });

  it('36§1：saveNow async 化——root 未解析也等得到（旧同步版＝静默丢这笔截枝穿透写）', async () => {
    const s = makeThreadStorage(); // cachedRoot 尚未解析（旧同步版在这里直接 return＝丢写）
    await s.saveNow({ headId: 'u1', messages: [item('u1', 'user', null)] });
    const re = await s.load();
    expect(re.messages.map((m) => m.message.id)).toEqual(['u1']);
    expect(re.headId).toBe('u1');
  });

  // ── R498-A（微型机探针实证）：同窗换根＝线程清场（load 根守卫只管重开那半，同窗换根
  //    旧实况＝cachedRoot 不失效 → 旧根线程冒充新根；修法＝resetForRootSwap 失效重解析＋根真变才抹档广播） ──
  it('R498-A：根真变＝抹档＋广播＋load 诚实空（反向自证＝旧实况「旧根线程冒充新根」当场红）', async () => {
    let fired = 0;
    const off = subscribeAiThreadReset(() => { fired++; });
    const s = makeThreadStorage();
    await s.append(item('u1', 'user', null));            // cachedRoot 解析＝D:/proj，档落键
    fakeRoot = 'D:/witness';                             // 同窗换根（bridgeStatus 现报新根）
    const changed = await s.resetForRootSwap();
    expect(changed).toBe(true);
    expect(fired).toBe(1);                               // 广播发了（内存清场靠它——AIPanel 订阅）
    expect(store.has('vv-ai-thread')).toBe(false);       // 档抹了
    const re = await s.load();
    expect(re.messages).toEqual([]);                     // load 诚实空（⛔ 旧根线程冒充）
    off();
  });

  it('R498-A：同根重开（generation 变路径不变）＝不抹不广播（「一窗一工程」语义不变）', async () => {
    let fired = 0;
    const off = subscribeAiThreadReset(() => { fired++; });
    const s = makeThreadStorage();
    await s.append(item('u1', 'user', null));
    const changed = await s.resetForRootSwap();          // fakeRoot 没动
    expect(changed).toBe(false);
    expect(fired).toBe(0);
    const re = await s.load();
    expect(re.messages.map((m) => m.message.id)).toEqual(['u1']);   // 线程照留
    off();
  });

  it('R498-A：面板没开过（root 未解析）就换根＝不广播（mount 后 load 走根守卫同样诚实空）', async () => {
    let fired = 0;
    const off = subscribeAiThreadReset(() => { fired++; });
    const s = makeThreadStorage();                       // cachedRoot=null（rootOf 没跑过）
    fakeRoot = 'D:/witness';
    const changed = await s.resetForRootSwap();
    expect(changed).toBe(false);                         // 无从比对＝不抹不广播
    expect(fired).toBe(0);
    off();
  });
});
