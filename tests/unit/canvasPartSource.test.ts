// ============================================================================
// R465／#202（部件绑定全链）⑯：编译画布 partSource 挂载／role 消费／沙盒回落。
// 格形照 R381 命令面板刀的 ⑬a-⑬d 字母子格（一刀三格、格名前缀编号）。
// 被测主人＝`src/canvas/partSourceMount.ts`（依赖注入假桥——`autoRecompile.test` 同款，
// ⛔ 起浏览器碰运气）＋`src/lib/gateSystem`（resolvePartRef 打分）＋`src/lib/docPartSource`
// （层2 先例正主）。localStorage 用内存替身（`gateSystemSavePart.test` 同款）——
// 沙盒回落那一格要 sandboxStore.list() 真跑起来。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountProjectPartSource, roleOfDoc, type HostPartBridge } from '../../src/canvas/partSourceMount';
import { getPartFileSource, resolvePartRef, setPartFileSource, setActivePartBindings, setActiveCtxDoc, setBindingPolicy } from '../../src/lib/gateSystem';
import { makePartSource } from '../../src/lib/docPartSource';
import { sandboxStore } from '../../src/store/sandboxStore';

/** node 环境没有 localStorage：装一颗内存实现（store 直读直写语义，`gateSystemSavePart.test` 同款） */
function memLS(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => { m.clear(); },
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    removeItem: (k: string) => { m.delete(k); },
    setItem: (k: string, v: string) => { m.set(k, v); },
  } as Storage;
}

/** 往沙盒旧档（localStorage）种文件——⑯ 的"回落/压过"对照组 */
function seedSandbox(rows: Array<{ name: string; graphJson: string; role?: 'circuit' | 'part' }>): void {
  for (const r of rows) {
    const f = sandboxStore.create(r.name, r.role);
    sandboxStore.save(f.id, r.graphJson);
  }
}

/** 假宿主桥：盘面由参数摆；`failAll`＝整桥炸（无壳环境形状）、`rejectBatch`＝只有批量臂缺席
 *  （扩展壳 dispatch 无 readSources 的形状——逐颗 readText 兜底要真走到） */
interface FakeBridgeOpts {
  docs?: string[];
  contents?: Record<string, string>;
  metaTables?: Record<string, string>;
  binds?: Record<string, string>;
  failAll?: boolean;
  rejectBatch?: boolean;
  onGetAllBindings?: (doc?: string) => void;
}
function fakeBridge(o: FakeBridgeOpts): HostPartBridge {
  const boom = (): never => { throw new Error('host bridge absent'); };
  return {
    listDocs: async () => {
      if (o.failAll) boom();
      const docs = o.docs ?? [];
      return { docs, total: docs.length, truncated: false };
    },
    readSources: async (paths: string[]) => {
      if (o.failAll || o.rejectBatch) boom();
      return new Map(paths.map((p) => [p, o.contents?.[p] ?? null]));
    },
    readText: async (rel: string) => {
      if (o.failAll) boom();
      const c = o.contents?.[rel];
      // R465 代理 WIP 的语法/型面修复（R466A 代笔）：内联 throw（boom() 的 never 收窄在 async 箭头
      // 返回位不生效＝TS2322 Promise<string|undefined>）——运行语义逐字同前（同句报错，⛔ 编空正文）。
      if (c === undefined) throw new Error('host bridge absent');   // 读不到＝抛（引擎折缺席，⛔ 编空正文）
      return c;
    },
    readMetaTable: async (rel: string) => {
      if (o.failAll) boom();
      const t = o.metaTables?.[rel];
      if (t === undefined) throw new Error('host bridge absent');   // 表不在/扩展壳无这颗臂＝抛（缺省 part 降级）
      return t;
    },
    getAllBindings: async (doc?: string) => {
      if (o.failAll) boom();
      o.onGetAllBindings?.(doc);
      return o.binds ?? {};
    },
  };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memLS());
});

afterEach(() => {
  // 单例复位（lib.test.ts 同款收尾）：部件源/绑定表/ctx/strict 档都⛔ 泄进下一格
  setPartFileSource(null);
  setActivePartBindings(null);
  setActiveCtxDoc('');
  setBindingPolicy(null);
  vi.unstubAllGlobals();
});

describe('R465／#202 ⑯：编译画布 partSource（挂载/role 消费/沙盒回落）', () => {
  it('⑯a 挂载：清单/正文从宿主桥进源（resolvePartRef 命中工程 .djs，⛔ 沙盒旧档抢中）＋扩展壳无批量臂＝逐颗兜底＋dispose 身份摘除', async () => {
    seedSandbox([{ name: 'adder.djs', graphJson: '{"cells":[{"sandbox":true}]}' }]);   // 同名旧档＝对照组
    const bindCalls: Array<string | undefined> = [];
    const m = await mountProjectPartSource(fakeBridge({
      docs: ['adder.djs', 'sub/ctrl.djs'],                 // 工程全量 .djs（⛔ 只 siblings——编译画布没有 init 推送可等）
      contents: { 'adder.djs': '{"cells":[{"host":true}]}', 'sub/ctrl.djs': '{"cells":[]}' },
      binds: { adder: 'adder.djs' },
      rejectBatch: true,                                    // 扩展壳形状：批量臂缺席 → 逐颗 readText 兜底
      onGetAllBindings: (doc) => bindCalls.push(doc),
    }), 'top.v');
    expect(getPartFileSource()).not.toBeNull();
    // 命中工程 .djs 的正文（⛔ 沙盒同档旧文）：host=true 那份进源
    expect(resolvePartRef('adder')!.file.name).toBe('adder.djs');
    expect(resolvePartRef('adder')!.file.graphJson).toContain('"host":true');
    expect(resolvePartRef('adder')!.file.graphJson).not.toContain('"sandbox":true');
    // 子目录部件也在源里（编译画布没有 doc 上下文＝工程全量清单）
    expect(resolvePartRef('ctrl')!.file.name).toBe('sub/ctrl.djs');
    // 绑定表取的是 ?src 那颗的目录链（DocApp getAllBindings(docName) 同款消费口）
    expect(bindCalls).toEqual(['top.v']);
    // dispose＝identity 摘除（partSearchRegistry.unregister 同款纪律）：摘完回 null
    m.dispose();
    expect(getPartFileSource()).toBeNull();
    // 幂等：再摘一次不抛、不动别人后挂的源
    expect(() => m.dispose()).not.toThrow();
  });

  it('⑯b role 消费：宿主 roles 表字面 circuit 降权、role:part 优先（⛔ 电路被当部件抢中）；DocApp 先例透传 role 字段', async () => {
    const m = await mountProjectPartSource(fakeBridge({
      docs: ['shapes/adder.djs', 'parts/adder.djs'],
      contents: { 'shapes/adder.djs': '{"cells":[{"id":"circuit"}]}', 'parts/adder.djs': '{"cells":[{"id":"part"}]}' },
      metaTables: { 'shapes/.verilogviz.json': JSON.stringify({ roles: { 'adder.djs': 'circuit' } }) },
    }));
    // 无作用域：缺省 part 的 parts/adder.djs 赢过 roles 折成 circuit 的 shapes/adder.djs（打分 role 分档）
    expect(resolvePartRef('adder')!.file.name).toBe('parts/adder.djs');
    // 有作用域：shapes 层里 circuit 文档仍是兜底候选（降权＝分档靠后，⛔ 除名——与宿主 doc_role_of 缺省语义同颗）
    expect(resolvePartRef('adder', 'shapes')!.file.name).toBe('shapes/adder.djs');
    m.dispose();
    // roleOfDoc＝桌面 doc_role_of 的同颗折法：字面 circuit 才降；缺席/词表外大小写＝缺省 part；键按本层相对名
    expect(roleOfDoc({ 'adder.djs': 'circuit' }, 'shapes/adder.djs')).toBe('circuit');
    expect(roleOfDoc({ 'adder.djs': 'Circuit' }, 'shapes/adder.djs')).toBe('part');
    expect(roleOfDoc(null, 'shapes/adder.djs')).toBe('part');
    expect(roleOfDoc({ 'other.djs': 'circuit' }, 'shapes/adder.djs')).toBe('part');
    // 层2（DocApp makePartSource 先例正主）：宿主 role 字段有则用、缺席缺省 part——⛔ 全员硬编码
    const src = makePartSource([
      { name: 'a.djs', content: '{"cells":[]}', role: 'circuit' },
      { name: 'b.djs', content: '{"cells":[]}' },
      { name: 'c.djs', content: '{"cells":[]}', role: 'part' },
    ], new Map());
    const list = src();
    expect(list.find((f) => f.id === 'a.djs')!.role).toBe('circuit');
    expect(list.find((f) => f.id === 'b.djs')!.role).toBe('part');
    expect(list.find((f) => f.id === 'c.djs')!.role).toBe('part');
  });

  it('⑯c 沙盒回落：宿主桥炸（无壳环境）＝挂载失败不半份上台，resolvePartRef 回落 sandboxStore.list() 照旧解', async () => {
    seedSandbox([{ name: 'adder.djs', graphJson: '{"cells":[{"id":"sb"}]}', role: 'part' }]);
    await expect(mountProjectPartSource(fakeBridge({ docs: ['adder.djs'], failAll: true }))).rejects.toThrow();
    // ⛔ 半份清单上台：挂载失败＝台空（取数与上台原子）
    expect(getPartFileSource()).toBeNull();
    // gateSystem 既有回落原样活着：localStorage 沙盒旧档照旧可解（r84 语义不回归）
    expect(resolvePartRef('adder')!.file.name).toBe('adder.djs');
    expect(resolvePartRef('adder')!.file.graphJson).toContain('"sb"');
  });
});
