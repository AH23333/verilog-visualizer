// AI生成
// 第三轮审查回归：gateSystem.savePartFile 的**覆盖语义**。
//
// 缺陷形状（审查 R3.1）：savePartFile 旧实现先用本地 uniqueDjsName（`_N` 后缀）
// 对目标名去重，再去 files 里找 existing——同名文件已存在时 target 被改成
// `name_1.djs`，existing 查不到 ⇒ 走 create 新建副本。后果：
//   ① 同一部件反复保存/快照恢复/重复导入 = 每次都落一颗孤儿副本，
//      副本绑定名是 `name_1`，按原绑定名 resolvePartRef 永远解析不到它，
//      改的内容"丢了"，垃圾文件越堆越多；
//   ② `_N` 后缀与 store.getUniqueName（` (N)`、文件＋文件夹一起算）纪律冲突。
// 正确语义：同名＝覆盖原档（savePartFile 是保存/写回，不是用户显式复制）。
// 文件夹同名占用则交给 store.create 的 getUniqueName 兜底拦截。
// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { savePartFile } from '../../src/lib/gateSystem';
import { sandboxStore } from '../../src/store/sandboxStore';

/** node 环境没有 localStorage：装一颗内存实现，按 store 直读直写语义喂它 */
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

describe('R3.1：savePartFile 同名保存必须覆盖原档', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memLS());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('文件夹下同名二次保存：库中仍只有一颗同名文件，内容被更新', () => {
    const first = savePartFile('m1', JSON.stringify({ cells: [{ id: 'a' }] }), 'f');
    expect(first.name).toBe('f/m1.djs');
    const second = savePartFile('m1', JSON.stringify({ cells: [{ id: 'b' }] }), 'f');
    expect(second.name).toBe('f/m1.djs');               // 同名覆盖，⛔ f/m1_1.djs
    const hits = sandboxStore.list().filter((f) => f.name.startsWith('f/m1'));
    expect(hits).toHaveLength(1);
    expect(sandboxStore.get(hits[0].id)!.graphJson).toContain('"id":"b"');
  });

  it('根目录同名二次保存同样覆盖，不产副本', () => {
    savePartFile('m2', JSON.stringify({ cells: [{ id: 'a' }] }));
    savePartFile('m2', JSON.stringify({ cells: [{ id: 'c' }] }));
    const hits = sandboxStore.list().filter((f) => f.name === 'm2.djs');
    expect(hits).toHaveLength(1);
    expect(sandboxStore.get(hits[0].id)!.graphJson).toContain('"id":"c"');
  });

  it('不同名各自落档，互不干扰（覆盖只认同名）', () => {
    savePartFile('x', '{"cells":[]}', 'd');
    savePartFile('y', '{"cells":[]}', 'd');
    expect(sandboxStore.list().filter((f) => f.name.startsWith('d/')).length).toBe(2);
  });
});