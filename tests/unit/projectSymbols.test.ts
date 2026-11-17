/**
 * UI 拉齐批 B25 闸：转到工程符号（Ctrl+T）——
 *  ① 索引构建（域过滤⛔非 Verilog／声明平铺／读失败跳过⛔炸全批）；
 *  ② 台账（memo 直回／in-flight 去重一枪／失效重建）；
 *  ③ 接线钉（命令带 Mod+T〔global——Monaco 不绑〕／ctx 臂三源同颗／失效两钩／i18n 键）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildSymbolIndex, ensureSymbolIndex, invalidateSymbolIndex, peekSymbolIndexForTest,
  type ProjectSymbol,
} from '../../src/app/projectSymbols';

beforeEach(() => invalidateSymbolIndex());

const V1 = 'module top;\nendmodule\nmodule sub;\nendmodule\n';
const V2 = '// module fake;\nmodule real_one;\n';

describe('B25 ①：索引构建', () => {
  it('域过滤⛔非 Verilog＋声明平铺（文件序/声明序）', async () => {
    const read = async (rel: string) => (rel === 'src/a.v' ? V1 : V2);
    const idx = await buildSymbolIndex(['src/a.v', 'doc/readme.md', 'src/b.vh', 'conf.json'], read);
    expect(idx).toEqual([
      { name: 'top', path: 'src/a.v', line: 1, kind: 'module' },
      { name: 'sub', path: 'src/a.v', line: 3, kind: 'module' },
      { name: 'real_one', path: 'src/b.vh', line: 2, kind: 'module' },   // 注释里的假 module 不算
    ]);
  });
  it('读失败＝跳过该颗（⛔ 一颗炸全批——诚实缺席）', async () => {
    const read = async (rel: string) => {
      if (rel === 'gone.v') throw new Error('不存在');
      return V1;
    };
    const idx = await buildSymbolIndex(['gone.v', 'ok.sv'], read);
    expect(idx.map((s) => s.path)).toEqual(['ok.sv', 'ok.sv']);
  });
});

describe('B25 ②：台账', () => {
  const fakeBuild = (rows: ProjectSymbol[], log: string[]) => async () => {
    log.push('build');
    return rows;
  };
  it('memo 直回（第二拍⛔ 重建）＋in-flight 去重一枪', async () => {
    const log: string[] = [];
    const rows: ProjectSymbol[] = [{ name: 'm', path: 'a.v', line: 1, kind: 'module' }];
    const [a, b] = await Promise.all([ensureSymbolIndex(fakeBuild(rows, log)), ensureSymbolIndex(fakeBuild(rows, log))]);
    expect(a).toBe(b);                    // 连击＝同一颗 Promise 的结果
    expect(log).toEqual(['build']);       // ⛔ 重复全量扫
    expect(await ensureSymbolIndex(fakeBuild(rows, log))).toEqual(rows);
    expect(log).toEqual(['build']);       // memo 直回⛔ 重建
  });
  it('失效＝重建（换根/改盘链路的数据源）', async () => {
    const log: string[] = [];
    const rows: ProjectSymbol[] = [{ name: 'm', path: 'a.v', line: 1, kind: 'module' }];
    await ensureSymbolIndex(fakeBuild(rows, log));
    expect(peekSymbolIndexForTest()).toHaveLength(1);
    invalidateSymbolIndex();
    expect(peekSymbolIndexForTest()).toBeNull();
    await ensureSymbolIndex(fakeBuild(rows, log));
    expect(log).toEqual(['build', 'build']);
  });
});

describe('B25 ③：接线钉', () => {
  it('命令带 Mod+T（global——Monaco 不绑这颗键）＋ctx 臂三源同颗', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'workbench.gotoSymbolInWorkspace'");
    expect(defs).toContain("keybinding: { base: 'Mod+T' },");
    const seg = defs.slice(defs.indexOf("id: 'workbench.gotoSymbolInWorkspace'"), defs.indexOf('run: (ctx) => ctx.gotoSymbolInWorkspace(),'));
    expect(seg).not.toContain("scope: 'local'");   // global（⛔ 学 gotoSymbol 的 local——Monaco 没有这颗内建）
    const reg = readFile('src/app/commands/registry.ts');
    expect(reg).toContain('gotoSymbolInWorkspace(): void;');
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, '走树同源').toContain('walkQuickOpenFiles((p) => bridgeChildrenOf(p), {})');
    expect(shell, '读文同源').toContain('(await bridgeReadSource(rel)).content');
    expect(shell, '跳行同源').toContain("requestIdeOpen({ kind: 'src', path: s.path, line: s.line })");
    expect(shell, '空态说破').toContain("idx.length === 0 ? t('工程里（Verilog 域）没有模块声明。')");
  });
  it('失效两钩（fsChanged 改盘＋换根）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('quickDirty.current = true;   // 批次②：走树缓存同拨脏（下次开 files 模重走）\n      invalidateSymbolIndex();');
    expect(shell).toContain('setMruTick(-1);   // B10：换根时悬挂的循环会话也收（cancelCycle 已含在 mruClear）\n      invalidateSymbolIndex();');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ['转到工程符号…', '输入以过滤模块名', '工程里（Verilog 域）没有模块声明。']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
  });
});

/* ── R497（wb42）追记：J-1 代次台账＋J-2 并发帽 ─────────────────────────────────────
 * J-1：旧形 ensureSymbolIndex 的 then 无条件写回 index/inflight——扫索引途中改盘/换根后
 *      旧扫描慢返回污染新索引（F12/Ctrl+T 跳已删旧位置＝文件头「⛔ 拿旧索引卖」本身）。
 *      修＝generation 计数，仅当代写账/清在途。
 * J-2：buildSymbolIndex 与 IdeShell 引用搜索的全量 Promise.all 无并发帽（2 万文件瞬时 2 万枪，
 *      与上游 QUICKOPEN_CONCURRENCY=8 纪律正面冲突）。修＝共享 mapWithConcurrency（同把尺）。 */
describe('R497 wb42 J-1：代次台账', () => {
  it('build 途中失效＝旧代慢返回不写账（只认新代结果）', async () => {
    let resolveOld!: (rows: ProjectSymbol[]) => void;
    const oldRows: ProjectSymbol[] = [{ name: 'old', path: 'old.v', line: 1, kind: 'module' }];
    const newRows: ProjectSymbol[] = [{ name: 'new', path: 'new.v', line: 1, kind: 'module' }];
    const p1 = ensureSymbolIndex(() => new Promise<ProjectSymbol[]>((r) => { resolveOld = r; }));
    invalidateSymbolIndex();                        // 途中改盘/换根（IdeShell 两钩）
    const p2 = ensureSymbolIndex(async () => newRows);
    resolveOld(oldRows);                            // 旧扫描慢返回
    await Promise.all([p1, p2]);
    expect(peekSymbolIndexForTest()).toEqual(newRows);   // 旧代结果被丢弃
  });
  it('旧代慢返回不清新代在途（连击去重保住）', async () => {
    let resolveOld!: (rows: ProjectSymbol[]) => void;
    let resolveNew!: (rows: ProjectSymbol[]) => void;
    const p1 = ensureSymbolIndex(() => new Promise<ProjectSymbol[]>((r) => { resolveOld = r; }));
    invalidateSymbolIndex();
    let builds = 0;
    const p2 = ensureSymbolIndex(() => {
      builds++;
      return new Promise<ProjectSymbol[]>((r) => { resolveNew = r; });
    });
    resolveOld([{ name: 'old', path: 'old.v', line: 1, kind: 'module' }]);
    await p1;
    // 新代在途仍在（没被旧 then 清掉）：再来一枪＝同一颗 Promise，⛔ 重复全量扫
    expect(ensureSymbolIndex(() => { builds++; return Promise.resolve([]); })).toBe(p2);
    resolveNew([{ name: 'm', path: 'a.v', line: 1, kind: 'module' }]);
    await p2;
    expect(builds).toBe(1);
  });
});

describe('R497 wb42 J-2：并发帽接线', () => {
  it('buildSymbolIndex 吃 mapWithConcurrency＋QUICKOPEN_CONCURRENCY（⛔ 裸 Promise.all 全量放枪）', () => {
    const src = readFile('src/app/projectSymbols.ts');
    expect(src).toContain('mapWithConcurrency(files.filter(isVerilogPath), QUICKOPEN_CONCURRENCY,');
  });
  it('IdeShell 引用搜索（Shift+F12）同吃（读文/走树同源纪律不破）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('mapWithConcurrency(scan.files.filter(isVerilogPath), QUICKOPEN_CONCURRENCY,');
    expect(shell).toContain('(await bridgeReadSource(rel)).content');   // 读文同源钉原样在场
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
