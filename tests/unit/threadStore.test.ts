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

import { makeThreadStorage, subscribeAiThreadReset, subscribeAiThreadPersistWarn } from '../../src/app/threadStore';
import { bridgeStatus } from '../../src/lib/host/desktop';
import type { ExportedMessageRepositoryItem } from '@assistant-ui/react';

const item = (id: string, role: 'user' | 'assistant', parentId: string | null): ExportedMessageRepositoryItem =>
  ({ message: { id, role, content: [], createdAt: new Date(0) } as unknown as ExportedMessageRepositoryItem['message'], parentId });
const textItem = (id: string, text: string): ExportedMessageRepositoryItem => ({
  message: { id, role: 'user', content: [{ type: 'text', text }], createdAt: new Date(0) } as unknown as ExportedMessageRepositoryItem['message'],
  parentId: null,
});
/** UI-68：线程键按工程根分命名空间（默认线程无尾缀，其余 `:id`）。 */
const threadAt = (id = 'default', root = 'D:/proj'): string =>
  `vv-ai-thread@${encodeURIComponent(root)}${id === 'default' ? '' : `:${id}`}`;
const indexAt = (root = 'D:/proj'): string => `vv-ai-threads@${encodeURIComponent(root)}`;
const threadPrefixAt = (root = 'D:/proj'): string => `${threadAt('default', root)}:`;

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

  it('UI-68：命名空间档坏掉＝当没有，⛔ 回落旧全局档复活过期历史', async () => {
    const s = makeThreadStorage();
    await s.append(item('u1', 'user', null));
    const scoped = store.get(threadAt())!;
    store.set('vv-ai-thread', scoped);                 // 旧全局档有一份可读历史
    store.set(threadAt(), '{坏 JSON');                 // 当前根命名空间档坏掉
    const reopened = makeThreadStorage();
    expect((await reopened.load()).messages).toEqual([]);
  });

  it('UI-68：删除已迁移线程时一并摘旧全局键，⛔ 下次迁移把它复活', async () => {
    const s = makeThreadStorage();
    await s.append(item('d1', 'user', null));
    const other = await s.createThread();
    await s.append(textItem('o1', '另一颗'));
    expect(other).toBeTruthy();
    // 造旧版现场：全局键 + 全局名单；命名空间键全缺席。
    const legacyDefault = store.get(threadAt())!;
    const legacyOther = store.get(threadAt(other!))!;
    const legacyIndex = store.get(indexAt())!;
    store.clear();
    store.set('vv-ai-thread', legacyDefault);
    store.set(`vv-ai-thread:${other}`, legacyOther);
    store.set('vv-ai-threads', legacyIndex);
    const reopened = makeThreadStorage();
    await reopened.listThreads();                       // 触发迁移
    expect(store.has('vv-ai-thread')).toBe(true);
    await reopened.activateThread('default');
    const binding = await reopened.getSessionBinding('default');
    expect(await reopened.deleteThread('default', binding!)).toMatchObject({ ok: true });
    expect(store.has('vv-ai-thread')).toBe(false);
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
  it('R498-A：根真变＝广播＋新根 load 诚实空，旧根历史留在原命名空间（⛔ 旧根线程冒充新根）', async () => {
    let fired = 0;
    const off = subscribeAiThreadReset(() => { fired++; });
    const s = makeThreadStorage();
    await s.append(item('u1', 'user', null));            // cachedRoot 解析＝D:/proj，档落键
    fakeRoot = 'D:/witness';                             // 同窗换根（bridgeStatus 现报新根）
    const changed = await s.resetForRootSwap();
    expect(changed).toBe(true);
    expect(fired).toBe(1);                               // 广播发了（内存清场靠它——AIPanel 订阅）
    expect(store.has(threadAt('default', 'D:/proj')), 'UI-68：旧根档保留可切回').toBe(true);
    expect(store.has(threadAt('default', 'D:/witness'))).toBe(false);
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

  // ── F13（15 号档甲·持久化）：rootOf 瞬时失败 ⛔ 缓存空串——旧形 catch 把 '' 钉进缓存
  //    且永不失效＝起手一拍失败、整窗 upsert/saveNow/delete 全系拒写＝整窗聊天不落盘、
  //    关窗即逝、零提示。修＝同笔重试一次＋两试都断才跳过（上屏广播一句）＋缓存保持未解析。 ──
  it('F13：根解析瞬时失败＝同笔重试成功照落（旧形：catch 钉空串＝一拍失败整窗停摆）', async () => {
    vi.mocked(bridgeStatus).mockImplementationOnce(async () => { throw new Error('瞬断'); });
    const s = makeThreadStorage();
    await s.append(item('u1', 'user', null));            // 第一试瞬断→同笔重试→解析成功→这笔照落
    expect((await s.load()).messages.map((m) => m.message.id)).toEqual(['u1']);
    await s.append(item('a1', 'assistant', 'u1'));       // 窗没停摆（缓存 ⛔ 钉过空串）
    expect((await s.load()).messages.map((m) => m.message.id)).toEqual(['u1', 'a1']);
  });

  it('F13：两试都断＝这笔跳过＋上屏广播一句＋下一笔仍重试（⛔ 永久停摆）', async () => {
    const warned: string[] = [];
    const off = subscribeAiThreadPersistWarn((r) => { warned.push(r); });
    vi.mocked(bridgeStatus).mockImplementationOnce(async () => { throw new Error('断1'); });
    vi.mocked(bridgeStatus).mockImplementationOnce(async () => { throw new Error('断2'); });
    const s = makeThreadStorage();
    await s.append(item('u1', 'user', null));            // 两试都断→这笔不落＋广播（上屏一句）
    expect(store.has(threadAt())).toBe(false);       // 这笔确实没落（诚实——根没解析到 ⛔ 造没归属的档）
    expect(warned.length, '上屏那句发了（订阅方 flashNote；⛔ 静默丢历史）').toBe(1);
    await s.append(item('a1', 'assistant', null));       // 下一笔：缓存没被钉死→重试→照落
    expect((await s.load()).messages.map((m) => m.message.id)).toEqual(['a1']);
    off();
  });

  it('R667qe：同一波根解析失败只广播一句（console 仍逐路留栈）', async () => {
    const warned: string[] = [];
    const off = subscribeAiThreadPersistWarn((r) => { warned.push(r); });
    const calls = vi.mocked(bridgeStatus);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    calls.mockImplementation(async () => { throw new Error('桥断'); });
    try {
      const s = makeThreadStorage();
      await Promise.all([s.load(), s.load(), s.load()]);
      expect(calls, '三路各两试（不共用解析，换线程语义不变）').toHaveBeenCalledTimes(6);
      expect(warned.length, '三路各喊一遍＝刷屏').toBe(1);
      expect(warn, 'console 里三路都在').toHaveBeenCalledTimes(3);
    } finally {
      calls.mockImplementation(async () => ({ shell: 'test', gatesPresent: false, bridgeListening: false, pendingApprovals: 0, projectRoot: fakeRoot }));
      warn.mockRestore();
      off();
    }
  });

  // ── F14（15 号档甲·存档）：档形版本——无 version 字段＝形状演化后旧档静默灌 runtime
  //    （threadStore 只验 root+messages）。修＝写端落 version:1；读端只认「缺席＝v1 旧档」
  //    与当前版，未来形状＝当没有（诚实清空）。 ──
  it('F14：版本闸——未来形状（version≠1）＝当没有；无 version 旧档（＝v1）照灌；写端落 version:1', async () => {
    // 未来形状（读写两端形状分家后）＝诚实清空（⛔ 静默灌 runtime）
    store.set('vv-ai-thread', JSON.stringify({ version: 99, root: fakeRoot, repo: { headId: 'x1', messages: [item('x1', 'user', null)] } }));
    const s = makeThreadStorage();
    expect((await s.load()).messages).toEqual([]);
    // 无 version 旧档（补版本字段前落的）＝v1 形状——照灌（存量 ⛔ 一刀切丢）
    store.set('vv-ai-thread', JSON.stringify({ root: fakeRoot, repo: { headId: 'l1', messages: [item('l1', 'user', null)] } }));
    expect((await s.load()).messages.map((m) => m.message.id)).toEqual(['l1']);
    // 写端永远落当前版（三个写站各钉：upsert/delete/saveNow）
    await s.append(item('u1', 'user', null));
    expect((JSON.parse(store.get(threadAt())!) as { version?: number }).version, 'upsert 写端落 version:1').toBe(1);
    await s.delete!([item('u1', 'user', null)]);
    expect((JSON.parse(store.get(threadAt())!) as { version?: number }).version, 'delete 写端落 version:1').toBe(1);
    await s.saveNow({ headId: 'u1', messages: [item('u1', 'user', null)] });
    expect((JSON.parse(store.get(threadAt())!) as { version?: number }).version, 'saveNow 写端落 version:1').toBe(1);
  });

  it('F16：localStorage 写入被拒＝上屏广播明确原因（⛔ 只进 console 静默丢历史）', async () => {
    const warned: string[] = [];
    const off = subscribeAiThreadPersistWarn((reason) => { warned.push(reason); });
    const setItem = vi.spyOn(localStorageStub, 'setItem').mockImplementationOnce(() => { throw new Error('quota exceeded'); });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const s = makeThreadStorage();
      await s.append(item('u1', 'user', null));
      expect(store.has(threadAt())).toBe(false);
      expect(warned, '用户看得见的持久化失败原因').toEqual([
        '⚠ 线程历史写不进本地存储（满了或被拒）——当前历史只在内存里，关闭后可能丢失。',
      ]);
    } finally {
      setItem.mockRestore();
      warn.mockRestore();
      off();
    }
  });

  // ── F15（15 号档甲·竞窗）：upsert/delete/saveNow 的 await 窗口内 resetForRootSwap 动手
  //    （cachedRoot 摘/换＋世代递增）＝这笔写⛔ 落。两道闸各钉一案：世代闸（挂起中的旧
  //    rootOf 醒来作废——⛔ 旧结果盖新缓存）＋写前再验 root（续体跑时 cachedRoot 已不是
  //    本次要写的那颗）。 ──
  it('F15 世代闸：upsert 挂在根解析上时同窗换根＝旧解析作废、这笔旧根写⛔ 落（旧形：旧根档越窗续写——换回原根时跨根污染回魂）', async () => {
    const s = makeThreadStorage();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    vi.mocked(bridgeStatus).mockImplementationOnce(async () => { await gate; return { shell: 'test', gatesPresent: false, bridgeListening: false, pendingApprovals: 0, projectRoot: 'D:/proj' }; });
    const p = s.append(item('u1', 'user', null));        // 停在 rootOf（cachedRoot=null，bridgeStatus 挂起）
    fakeRoot = 'D:/witness';
    const swap = s.resetForRootSwap();                   // 世代递增＋cachedRoot 钉到新根（before=null → 不抹不广播——R498-A 案⑤形状）
    await swap;
    expect(store.has(threadAt())).toBe(false);
    release();                                           // 旧解析醒来——世代对不上＝作废（⛔ cachedRoot 被旧根盖掉）
    await p;
    expect(store.has(threadAt()), '旧根写被世代闸拦下（旧形：{root:D:/proj,u1} 落键＝新根缓存被旧根盖）').toBe(false);
    fakeRoot = 'D:/proj';                                // 换回原根
    const s2 = makeThreadStorage();                      // 新颗（cachedRoot 干净）
    expect((await s2.load()).messages, '跨根污染 ⛔ 回魂').toEqual([]);
  });

  it('F15 写前再验 root：rootOf 命中缓存后的微任务窗内换根动手＝这笔写⛔ 落（写前再验＝15 号档处方）', async () => {
    const s = makeThreadStorage();
    await s.append(item('seed', 'user', null));          // cachedRoot='D:/proj'，键落 seed
    fakeRoot = 'D:/witness';
    let releaseSwap!: () => void;
    const swapGate = new Promise<void>((r) => { releaseSwap = r; });
    vi.mocked(bridgeStatus).mockImplementationOnce(async () => { await swapGate; return { shell: 'test', gatesPresent: false, bridgeListening: false, pendingApprovals: 0, projectRoot: fakeRoot }; });
    const p = s.append(item('u1', 'user', null));        // rootOf 命中缓存（resolved）——续体在微任务
    const swap = s.resetForRootSwap();                   // 同步段先跑：cachedRoot=null＋世代递增；bridgeStatus 挂起
    await p;                                             // append 续体已跑完（换根 bridgeStatus 还挂着＝抹键未到）
    const mid = store.get(threadAt());
    expect(mid && JSON.parse(mid).repo.messages.some((m: { message: { id: string } }) => m.message.id === 'u1'),
      '换根在途的写⛔ 落（写前再验 root：cachedRoot 已被摘——旧形这里 u1 已混进旧根档）').toBe(false);
    releaseSwap();
    await swap;                                          // 换根收口：根真变＝广播（旧根历史不抹）
    expect(store.has(threadAt()), 'UI-68：旧根档保留，切回仍可读').toBe(true);
  });

  it('F15 写序闸（delete/saveNow 同款）：换根动手后的微任务窗内 delete 摘 seed ⛔ 落、saveNow 盖档 ⛔ 落（旧形：一摘一盖各自越窗）', async () => {
    const s = makeThreadStorage();
    await s.append(item('seed', 'user', null));          // cachedRoot='D:/proj'，键落 seed
    fakeRoot = 'D:/witness';
    let releaseSwap!: () => void;
    const swapGate = new Promise<void>((r) => { releaseSwap = r; });
    vi.mocked(bridgeStatus).mockImplementationOnce(async () => { await swapGate; return { shell: 'test', gatesPresent: false, bridgeListening: false, pendingApprovals: 0, projectRoot: fakeRoot }; });
    const pDel = s.delete!([item('seed', 'user', null)]);                          // rootOf 命中缓存——续体在微任务
    const pSave = s.saveNow({ headId: 'n1', messages: [item('n1', 'user', null)] }); // 同款（续体排后）
    const swap = s.resetForRootSwap();                   // 同步段先跑：cachedRoot=null＋世代递增
    await pDel;
    await pSave;
    const mid = JSON.parse(store.get(threadAt())!) as { repo: { messages: Array<{ message: { id: string } }> } };
    expect(mid.repo.messages.some((m) => m.message.id === 'seed'),
      '换根在途：seed 档原样（delete ⛔ 摘、saveNow ⛔ 盖——写前再验 root 各自拦下）').toBe(true);
    releaseSwap();
    await swap;                                          // 换根收口：根真变＝广播（旧根历史不抹）
    expect(store.has(threadAt()), 'UI-68：旧根档保留，切回仍可读').toBe(true);
  });

  it('F15 顺刀：upsert 存档根对账——他窗/旧根档（s.root≠当前根）⛔ merge 进新根存档（旧形：load 有根守卫、upsert 没有＝跨窗污染冒充）', async () => {
    const s1 = makeThreadStorage();
    await s1.append(item('old1', 'user', null));         // 旧根档落键（root='D:/proj'）
    fakeRoot = 'D:/other';                               // 他窗/换工程——存档还是旧根的
    const s2 = makeThreadStorage();
    await s2.append(item('new1', 'user', null));         // 新根第一笔——旧形会把 old1 merge 进来冒充
    const repo = await s2.load();
    expect(repo.messages.map((m) => m.message.id), '新根档从新起笔（旧根消息 ⛔ 混入）').toEqual(['new1']);
  });

  it('会话①：旧单线程档原样收编 default；名单标题跟首条用户消息走', async () => {
    store.set('vv-ai-thread', JSON.stringify({ root: fakeRoot, repo: { headId: 'l1', messages: [textItem('l1', '  修好\n 顶层模块  ')] } }));
    const s = makeThreadStorage();
    expect(s.scopeId).toBe('default');
    const list = await s.listThreads();
    expect(list.activeId).toBe('default');
    expect(list.threads).toHaveLength(1);
    expect(list.threads[0]).toMatchObject({ id: 'default', title: '修好 顶层模块', messageCount: 1 });
    expect((await s.load()).messages.map((m) => m.message.id)).toEqual(['l1']);
  });

  it('会话②：新建／切换互不串消息；scopeId 随会话变，回默认仍读旧档', async () => {
    const s = makeThreadStorage();
    await s.append(textItem('d1', '默认会话'));
    const id = await s.createThread();
    expect(id).toBeTruthy();
    expect(s.scopeId).toBe(id);
    expect((await s.load()).messages).toEqual([]);
    await s.append(textItem('n1', '新会话'));
    expect((await s.listThreads()).threads.map((meta) => meta.id)).toEqual([id, 'default']);
    expect(await s.activateThread('default')).not.toBeNull();
    expect(s.scopeId).toBe('default');
    expect((await s.load()).messages.map((m) => m.message.id)).toEqual(['d1']);
    expect(await s.activateThread(id!)).not.toBeNull();
    expect((await s.load()).messages.map((m) => m.message.id)).toEqual(['n1']);
  });

  it('会话③：重开实例恢复 activeId 与各档；saveNow 截枝只改当前会话', async () => {
    const s = makeThreadStorage();
    await s.append(textItem('d1', '默认会话'));
    const id = await s.createThread();
    await s.append(textItem('n1', '新会话'));
    await s.append(item('n2', 'assistant', 'n1'));
    const reopened = makeThreadStorage();
    const list = await reopened.listThreads();
    expect(list.activeId).toBe(id);
    expect(reopened.scopeId).toBe(id);
    expect((await reopened.load()).messages.map((m) => m.message.id)).toEqual(['n1', 'n2']);
    await reopened.saveNow({ headId: 'n1', messages: [textItem('n1', '新会话')] });
    await reopened.activateThread('default');
    expect((await reopened.load()).messages.map((m) => m.message.id)).toEqual(['d1']);
    await reopened.activateThread(id!);
    expect((await reopened.load()).messages.map((m) => m.message.id)).toEqual(['n1']);
  });

  it('会话④：换根后旧根全部档与名单保留可切回；新根诚实空（UI-68 ⛔ 旧根会话回魂）', async () => {
    const s = makeThreadStorage();
    await s.append(textItem('d1', '默认会话'));
    const id = await s.createThread();
    await s.append(textItem('n1', '新会话'));
    expect(store.has(threadAt())).toBe(true);
    expect(store.has(threadAt(id!))).toBe(true);
    expect(store.has(indexAt())).toBe(true);
    fakeRoot = 'D:/next';
    expect(await s.resetForRootSwap()).toBe(true);
    expect(store.has(threadAt('default', 'D:/proj')), '旧根默认档保留').toBe(true);
    expect(store.has(threadAt(id!, 'D:/proj')), '旧根会话档保留').toBe(true);
    expect(store.has(indexAt('D:/proj')), '旧根名单保留').toBe(true);
    expect((await s.load()).messages).toEqual([]);
    expect((await s.listThreads()).threads.map((meta) => meta.id)).toEqual(['default']);
    fakeRoot = 'D:/proj';
    const reopened = makeThreadStorage();
    const oldList = await reopened.listThreads();
    expect(oldList.activeId, '切回旧根恢复它自己的活动会话').toBe(id);
    expect((await reopened.load()).messages.map((m) => m.message.id)).toEqual(['n1']);
  });

  it('会话⑤：旧档 latest、新会话 new；绑定后 resume 且穿过 update/saveNow/重开', async () => {
    const s = makeThreadStorage();
    await s.append(textItem('legacy', '旧档'));
    expect(await s.getSessionBinding('default')).toEqual({ localThreadId: 'default', sessionMode: 'latest' });
    const id = await s.createThread();
    const expected = await s.getSessionBinding(id!);
    expect(expected).toEqual({ localThreadId: id, sessionMode: 'new' });
    expect(await s.bindOcSession(id!, expected!, 'ses-A')).toBe(true);
    await s.append(textItem('a1', 'A 的第一句'));
    await s.saveNow({ headId: 'a1', messages: [textItem('a1', 'A 的第一句')] });
    const reopened = makeThreadStorage();
    expect(await reopened.getSessionBinding(id!)).toEqual({ localThreadId: id, sessionMode: 'resume', ocSessionId: 'ses-A' });
  });

  it('会话绑定可同笔落下截枝后的历史（分支重跑不留下旧上下文＋新会话的中间态）', async () => {
    const s = makeThreadStorage();
    await s.append(textItem('u1', '第一句'));
    await s.append(textItem('u2', '第二句'));
    const expected = await s.getSessionBinding('default');
    const shortened = { headId: 'u1', messages: [textItem('u1', '第一句')] };
    expect(await s.bindOcSession('default', expected!, 'ses-branch', shortened)).toBe(true);
    const reopened = makeThreadStorage();
    expect((await reopened.load()).messages.map((it) => it.message.id)).toEqual(['u1']);
    expect(await reopened.getSessionBinding('default')).toEqual({ localThreadId: 'default', sessionMode: 'resume', ocSessionId: 'ses-branch' });
  });

  it('会话⑥：迟到绑定⛔ 冒领别会话或覆盖已经变化的绑定', async () => {
    const s = makeThreadStorage();
    const a = await s.createThread();
    const expectedA = await s.getSessionBinding(a!);
    expect(await s.bindOcSession(a!, expectedA!, 'ses-A')).toBe(true);
    expect(await s.bindOcSession(a!, expectedA!, 'ses-late')).toBe(false);
    const b = await s.createThread();
    expect(await s.bindOcSession(a!, expectedA!, 'ses-A2')).toBe(false);
    expect(await s.getSessionBinding(b!)).toEqual({ localThreadId: b, sessionMode: 'new' });
  });

  it('会话⑦：append 等根时切到别会话，迟到消息⛔ 落进新会话', async () => {
    const other = 'thread-other';
    store.set('vv-ai-threads', JSON.stringify({
      version: 2, root: fakeRoot, activeId: 'default',
      threads: [
        { id: 'default', title: '', createdAt: 1, updatedAt: 1, messageCount: 0 },
        { id: other, title: '', createdAt: 2, updatedAt: 2, messageCount: 0 },
      ],
    }));
    store.set(`vv-ai-thread:${other}`, JSON.stringify({ root: fakeRoot, repo: { headId: null, messages: [] } }));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    vi.mocked(bridgeStatus).mockImplementationOnce(async () => {
      await gate;
      return { shell: 'test', gatesPresent: false, bridgeListening: false, pendingApprovals: 0, projectRoot: fakeRoot };
    });
    const s = makeThreadStorage();
    const late = s.append(textItem('late', '旧会话迟到消息'));
    await s.activateThread(other);
    release();
    await late;
    const stored = JSON.parse(store.get(threadAt(other))!) as { repo: { messages: unknown[] } };
    expect(stored.repo.messages).toEqual([]);
  });

  it('会话⑧：saveNow 等根时切走再切回，旧快照⛔ 盖掉会话里的新消息', async () => {
    const other = 'thread-other';
    store.set('vv-ai-threads', JSON.stringify({
      version: 2, root: fakeRoot, activeId: 'default',
      threads: [
        { id: 'default', title: '', createdAt: 1, updatedAt: 1, messageCount: 1 },
        { id: other, title: '', createdAt: 2, updatedAt: 2, messageCount: 0 },
      ],
    }));
    store.set('vv-ai-thread', JSON.stringify({ root: fakeRoot, repo: { headId: 'seed', messages: [textItem('seed', '原消息')] } }));
    store.set(`vv-ai-thread:${other}`, JSON.stringify({ root: fakeRoot, repo: { headId: null, messages: [] } }));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    vi.mocked(bridgeStatus).mockImplementationOnce(async () => {
      await gate;
      return { shell: 'test', gatesPresent: false, bridgeListening: false, pendingApprovals: 0, projectRoot: fakeRoot };
    });
    const s = makeThreadStorage();
    const stale = s.saveNow({ headId: 'stale', messages: [textItem('stale', '旧快照')] });
    await s.activateThread(other);
    await s.activateThread('default');
    await s.append(textItem('fresh', '会话里的新消息'));
    release();
    await stale;
    const stored = JSON.parse(store.get(threadAt())!) as { repo: { messages: Array<{ message: { id: string } }> } };
    expect(stored.repo.messages.map((message) => message.message.id)).toEqual(['seed', 'fresh']);
  });

  it('会话⑨：自定义标题穿过首条消息、saveNow 与重开；空标题和未知线程拒绝', async () => {
    const s = makeThreadStorage();
    const id = await s.createThread();
    expect(await s.renameThread(id!, '  时钟域\n  分析  ')).toBe(true);
    await s.append(textItem('u1', '第一条消息不能把自定义标题盖回去'));
    await s.saveNow({ headId: 'u1', messages: [textItem('u1', '第一条消息不能把自定义标题盖回去')] });
    const reopened = makeThreadStorage();
    const list = await reopened.listThreads();
    expect(list.threads.find((meta) => meta.id === id)?.title).toBe('时钟域 分析');
    expect(await reopened.renameThread(id!, '   ')).toBe(false);
    expect(await reopened.renameThread('thread-missing', '不存在')).toBe(false);
    expect((await reopened.listThreads()).threads.find((meta) => meta.id === id)?.title).toBe('时钟域 分析');
  });

  it('会话⑩：搜索覆盖自定义标题与正文、英文大小写不敏感，且不改变当前会话', async () => {
    const s = makeThreadStorage();
    await s.append(textItem('d1', 'Verilog counter review'));
    const clock = await s.createThread();
    await s.append(textItem('c1', 'always @(posedge clk) q <= d;'));
    await s.renameThread(clock!, 'Clock domain');
    const sandbox = await s.createThread();
    await s.append(textItem('s1', 'sandbox waveform analysis'));
    expect((await s.searchThreads('CLOCK')).threads.map((meta) => meta.id)).toEqual([clock]);
    expect((await s.searchThreads('POSEDGE')).threads.map((meta) => meta.id)).toEqual([clock]);
    expect((await s.searchThreads('verilog')).threads.map((meta) => meta.id)).toEqual(['default']);
    expect((await s.searchThreads('waveform')).threads.map((meta) => meta.id)).toEqual([sandbox]);
    expect((await s.searchThreads('  ')).threads).toHaveLength(3);
    expect((await s.searchThreads('no-such-message')).threads).toEqual([]);
    expect(s.scopeId).toBe(sandbox);
  });

  it('整会话 fork 原样克隆历史、附件与引用元数据，并绑定真实新会话', async () => {
    const s = makeThreadStorage();
    await s.append(textItem('u1', '第一句'));
    await s.append(item('a1', 'assistant', 'u1'));
    const quoted = {
      message: {
        id: 'u2', role: 'user', createdAt: new Date(0),
        content: [{ type: 'text', text: '第二句' }],
        attachments: [{ id: 'agent-context:/tmp/a.v', type: 'agent-context', status: { type: 'complete' }, content: [{ type: 'data', name: 'agent-context', data: { path: '/tmp/a.v', kind: 'file' } }] }],
        metadata: { quote: { messageId: 'u1', text: '第一句' } },
      } as unknown as ExportedMessageRepositoryItem['message'],
      parentId: 'a1',
    };
    await s.append(quoted);
    const expected = await s.getSessionBinding('default');
    expect(await s.bindOcSession('default', expected!, 'ses-source')).toBe(true);
    const bound = await s.getSessionBinding('default');
    const sourceRepo = await s.load();
    const forked = await s.forkThread('default', bound!, 'ses-fork');
    expect(forked.ok).toBe(true);
    if (!forked.ok) throw new Error(`fork failed: ${forked.reason}`);
    expect(forked.localThreadId).not.toBe('default');
    expect(forked.repo).toEqual(sourceRepo);
    expect(forked.repo.messages.map((entry) => entry.message.id)).toEqual(['u1', 'a1', 'u2']);
    expect(JSON.parse(store.get(threadAt(forked.localThreadId))!)).toMatchObject({
      root: fakeRoot, ocSessionId: 'ses-fork', sessionMode: 'resume', repo: sourceRepo,
    });
    expect(JSON.parse(store.get(threadAt())!)).toMatchObject({ ocSessionId: 'ses-source', repo: sourceRepo });
    const reopened = makeThreadStorage();
    expect((await reopened.listThreads()).activeId).toBe(forked.localThreadId);
    expect(await reopened.load()).toEqual(sourceRepo);
    expect(await reopened.getSessionBinding(forked.localThreadId)).toEqual({
      localThreadId: forked.localThreadId, sessionMode: 'resume', ocSessionId: 'ses-fork',
    });
  });

  it('整会话 fork 拒绝未绑定与迟到绑定，不制造本地或后端孤儿', async () => {
    const s = makeThreadStorage();
    await s.append(textItem('u1', '第一句'));
    const unbound = await s.getSessionBinding('default');
    expect(await s.forkThread('default', unbound!, '')).toEqual({ ok: false, reason: 'unbound' });
    expect(await s.forkThread('default', unbound!, 'ses-late')).toEqual({ ok: false, reason: 'unbound' });
    expect(await s.bindOcSession('default', unbound!, 'ses-source')).toBe(true);
    expect(await s.forkThread('default', unbound!, 'ses-fork')).toEqual({ ok: false, reason: 'stale' });
    expect([...store.keys()].filter((key) => key.startsWith(threadPrefixAt()))).toEqual([]);
  });

  it('绑定会话删除先由调用层完成后端，本地删除切换下一颗且 default 不复活', async () => {
    const s = makeThreadStorage();
    await s.append(textItem('d1', '默认会话'));
    const defaultBinding = await s.getSessionBinding('default');
    await s.bindOcSession('default', defaultBinding!, 'ses-default');
    const boundDefault = await s.getSessionBinding('default');
    const other = await s.createThread();
    await s.append(textItem('o1', '另一颗'));
    const otherBinding = await s.getSessionBinding(other!);
    await s.bindOcSession(other!, otherBinding!, 'ses-other');
    const otherRepo = await s.load();
    await s.activateThread('default');
    expect(await s.deleteThread('default', boundDefault!)).toEqual({ ok: true, nextActiveId: other });
    expect(store.has(threadAt())).toBe(false);
    expect(s.scopeId).toBe(other);
    const reopened = makeThreadStorage();
    const list = await reopened.listThreads();
    expect(list.activeId).toBe(other);
    expect(list.threads.map((meta) => meta.id)).toEqual([other]);
    expect(await reopened.load()).toEqual(JSON.parse(JSON.stringify(otherRepo)));
  });

  it('最后一颗线程拒绝删除；迟到绑定与名单写失败也保留本地线程', async () => {
    const s = makeThreadStorage();
    await s.append(textItem('only', '唯一会话'));
    const binding = await s.getSessionBinding('default');
    expect(await s.deleteThread('default', binding!)).toEqual({ ok: false, reason: 'last' });
    expect(store.has(threadAt())).toBe(true);
    const other = await s.createThread();
    await s.activateThread('default');
    expect(await s.deleteThread('default', { localThreadId: 'default', sessionMode: 'new' })).toEqual({ ok: false, reason: 'stale' });
    const setItem = vi.spyOn(localStorageStub, 'setItem').mockImplementationOnce(() => { throw new Error('quota exceeded'); });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(await s.deleteThread('default', binding!)).toEqual({ ok: false, reason: 'persist' });
      expect(store.has(threadAt())).toBe(true);
      expect((await s.listThreads()).threads.some((meta) => meta.id === 'default')).toBe(true);
      expect(s.scopeId).toBe('default');
    } finally {
      setItem.mockRestore();
      warn.mockRestore();
    }
    expect(other).toBeTruthy();
  });

  it('fork 名单写失败会摘掉自己刚写的本地键，源线程与活动页不变', async () => {
    const s = makeThreadStorage();
    await s.append(textItem('u1', '第一句'));
    const binding = await s.getSessionBinding('default');
    await s.bindOcSession('default', binding!, 'ses-source');
    const bound = await s.getSessionBinding('default');
    const beforeKeys = [...store.keys()];
    const setItem = vi.spyOn(localStorageStub, 'setItem').mockImplementationOnce(() => { throw new Error('quota exceeded'); });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(await s.forkThread('default', bound!, 'ses-fork')).toEqual({ ok: false, reason: 'persist' });
      expect([...store.keys()]).toEqual(beforeKeys);
      expect(s.scopeId).toBe('default');
      expect(await s.getSessionBinding('default')).toEqual({ localThreadId: 'default', sessionMode: 'resume', ocSessionId: 'ses-source' });
    } finally {
      setItem.mockRestore();
      warn.mockRestore();
    }
  });
});
