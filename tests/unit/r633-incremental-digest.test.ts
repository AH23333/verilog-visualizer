// R633：桌面壳 autoRecompile 的内容摘要快路闸——单测（设计口径见 autoRecompile.ts 头注第四道）。
// 语义＝digest 命中的那拍 materialize/bindings/parse 整段零跑；快路失灵＝落回全量旧形（⛔ 假跳）。
// 旧册 autoRecompile.test.ts 九格＝digestDisk 缺席的老形（可选 deps 零漂移），两册并跑互为对照。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createAutoRecompile } from '../../src/canvas/autoRecompile';
import { contentDigest, closureDigestPaths } from '../../shared/compileClosure';
import type { CompileJob } from '../../shared/compileClosure';

const REPO = join(__dirname, '..', '..');

describe('contentDigest（R633 快路指纹）', () => {
  it('定序稳定：同快照乱序喂＝同码', () => {
    const a = contentDigest([{ name: 'b.v', content: '2' }, { name: 'a.v', content: '1' }]);
    const b = contentDigest([{ name: 'a.v', content: '1' }, { name: 'b.v', content: '2' }]);
    expect(a).toBe(b);
  });

  it('敏感三径：内容变/名变/颗数变都换码', () => {
    const base = contentDigest([{ name: 'a.v', content: 'x' }]);
    expect(contentDigest([{ name: 'a.v', content: 'y' }])).not.toBe(base);
    expect(contentDigest([{ name: 'b.v', content: 'x' }])).not.toBe(base);
    expect(contentDigest([{ name: 'a.v', content: 'x' }, { name: 'c.v', content: '' }])).not.toBe(base);
  });

  it('missing↔有值自带版本：meta 文件出现/消失都进账（null 与 "" 不同码）', () => {
    const missing = contentDigest([{ name: '.verilogviz.json', content: null }]);
    const empty = contentDigest([{ name: '.verilogviz.json', content: '' }]);
    const present = contentDigest([{ name: '.verilogviz.json', content: '{"bindings":{}}' }]);
    expect(missing).not.toBe(empty);
    expect(missing).not.toBe(present);
    expect(empty).not.toBe(present);
  });
});

describe('closureDigestPaths（R633 快路账名）', () => {
  it('files∪bindingRefs∪entry 全进账，小写键定序去重（行名保原始大小写——R635 定罪③：账名当读盘清单用）', () => {
    const j: CompileJob = {
      files: [{ name: 'Top.v', content: 'm' }, { name: 'sub/a.v', content: 'n' }],
      topModule: 'top',
      entryName: 'TOP.V',
      bindingRefs: ['sub/A.v', 'ghost.v'],
    };
    expect(closureDigestPaths(j)).toEqual(['ghost.v', 'sub/a.v', 'Top.v']);
  });

  it('源码钉（R635）：CanvasApp 接线⛔ 读 .verilogviz.json（射程外恒 null＝假跳源）、绑定维逐目录 getAllBindings', () => {
    const src = readFileSync(join(REPO, 'src', 'canvas', 'CanvasApp.tsx'), 'utf8');
    expect(src).not.toMatch(/want\.add\(.*\.verilogviz\.json/);            // 定罪①的旧接线形必须消失
    expect(src).toContain('h.getAllBindings(d ? `${d}/_` : \'_\')');      // 定罪②：逐目录链快照（与 bindCache 同数量）
  });
});

function mkJob(content: string, extra: Array<[string, string]> = []): CompileJob {
  return {
    files: [{ name: 'top.v', content }, ...extra.map(([name, c]) => ({ name, content: c }))],
    topModule: 'top',
    entryName: 'top.v',
  };
}

describe('autoRecompile 快路闸（R633）', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('首拍立账→盘没变的第二拍＝零重算零 push（不相干保存快路命中）；盘变了＝落回全量', async () => {
    let disk = 'D1';
    let content = 'module top; endmodule';
    const deps = {
      isOn: vi.fn(async () => true),
      isCompiling: vi.fn(() => false),
      recompute: vi.fn(async () => mkJob(content)),
      push: vi.fn(),
      digestDisk: vi.fn(async () => disk),
    };
    const h = createAutoRecompile(deps);
    h.tick();
    await vi.advanceTimersByTimeAsync(300);
    expect(deps.recompute).toHaveBeenCalledTimes(1);   // 首拍无账＝全量（立账走 digestDisk 同路）
    expect(deps.push).toHaveBeenCalledTimes(1);
    h.tick();
    await vi.advanceTimersByTimeAsync(300);
    expect(deps.recompute).toHaveBeenCalledTimes(1);   // 盘 digest 没动＝快路命中：⛔ 重算（materialize/bindings/parse 零跑）
    expect(deps.push).toHaveBeenCalledTimes(1);
    disk = 'D2'; content = 'module top; input a; endmodule';
    h.tick();
    await vi.advanceTimersByTimeAsync(300);
    expect(deps.recompute).toHaveBeenCalledTimes(2);   // digest 变了＝落回全量（真身仍由闭包判）
    expect(deps.push).toHaveBeenCalledTimes(2);
    h.dispose();
  });

  it('digestDisk 整批失灵（回 null）＝永不快路命中，拍拍照旧形走全量', async () => {
    const deps = {
      isOn: async () => true,
      isCompiling: () => false,
      recompute: vi.fn(async () => mkJob('same')),
      push: vi.fn(),
      digestDisk: vi.fn(async () => null),
    };
    const h = createAutoRecompile(deps);
    h.tick();
    await vi.advanceTimersByTimeAsync(300);
    h.tick();
    await vi.advanceTimersByTimeAsync(300);
    expect(deps.recompute).toHaveBeenCalledTimes(2);   // 快路失灵＝保守全量（第二拍重算）
    expect(deps.push).toHaveBeenCalledTimes(1);        // 但内容没变＝指纹闸拦住 push（旧语义原样）
    h.dispose();
  });

  it('账随新闭包换名册：闭包多了文件后，快路按新行集问 digest', async () => {
    let disk = 'D1';
    let second = false;
    const digestDisk = vi.fn(async (paths: string[]) => paths.join('|') + '@' + disk);
    const deps = {
      isOn: async () => true,
      isCompiling: () => false,
      recompute: vi.fn(async () => (second ? mkJob('a', [['lib.v', 'b']]) : mkJob('a'))),
      push: vi.fn(),
      digestDisk,
    };
    const h = createAutoRecompile(deps);
    h.tick();
    await vi.advanceTimersByTimeAsync(300);                       // 首拍账名＝{top.v}
    second = true; disk = 'D2';
    h.tick();
    await vi.advanceTimersByTimeAsync(300);                       // digest 差＝全量；新 job 带 lib.v＝换账
    const lastPathsArg = digestDisk.mock.calls[digestDisk.mock.calls.length - 1][0] as string[];
    expect(lastPathsArg).toContain('lib.v');                      // 落账跟最新闭包，不抱旧名册
    h.tick();
    await vi.advanceTimersByTimeAsync(300);                        // 盘没再动＝新名册下快路命中
    expect(deps.recompute).toHaveBeenCalledTimes(2);
    h.dispose();
  });

  it('R635 轮次牌：晚到的旧落账回包⛔ 污染新账（旧 digest 配新账名＝白跑一拍）', async () => {
    let releaseStale!: (d: string) => void;
    const stale = new Promise<string>((r) => { releaseStale = r; });
    let n = 0;
    const deps = {
      isOn: async () => true,
      isCompiling: () => false,
      recompute: vi.fn(async () => mkJob(`c${++n}`)),          // 每拍内容都变＝每拍都落账
      push: vi.fn(),
      digestDisk: vi.fn<(p: string[]) => Promise<string | null>>().mockReturnValueOnce(stale).mockResolvedValue('FRESH'),
    };
    const h = createAutoRecompile(deps);
    h.tick();
    await vi.advanceTimersByTimeAsync(300);                     // 拍1：全量＋落账 A 悬空
    h.tick();
    await vi.advanceTimersByTimeAsync(300);                     // 拍2：账没立成→全量＋落账 B＝FRESH 落地
    releaseStale('STALE');                                     // 拍1 的旧回包现在才到
    await vi.advanceTimersByTimeAsync(0);
    h.tick();
    await vi.advanceTimersByTimeAsync(300);                     // 拍3：快路比对 FRESH vs 账 FRESH＝命中零重算
    expect(deps.recompute).toHaveBeenCalledTimes(2);            // 有牌＝账体保 FRESH，拍3 命中；无牌＝STALE 覆盖，拍3 变白跑第 3 枪
    expect(deps.push).toHaveBeenCalledTimes(2);
    h.dispose();
  });

  it('快路在闸后：isCompiling 为真时 digest 再稳也不跑快路；开关关着＝digestDisk 零调用', async () => {
    const deps = {
      isOn: async () => true,
      isCompiling: () => true,
      recompute: vi.fn(async () => mkJob('x')),
      push: vi.fn(),
      digestDisk: vi.fn(async () => 'D'),
    };
    const h = createAutoRecompile(deps);
    h.tick();
    await vi.advanceTimersByTimeAsync(300);
    expect(deps.digestDisk).toHaveBeenCalledTimes(0);   // 编译中 bail＝快路都不问
    h.dispose();
    const off = { ...deps, isOn: async () => false, isCompiling: () => false, digestDisk: vi.fn(async () => 'D') };
    const h2 = createAutoRecompile(off);
    h2.tick();
    await vi.advanceTimersByTimeAsync(300);
    expect(off.digestDisk).toHaveBeenCalledTimes(0);    // 闸3 关着＝整腿零触碰
    h2.dispose();
  });
});
