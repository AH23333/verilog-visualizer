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

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
