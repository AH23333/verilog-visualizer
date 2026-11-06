/**
 * UI 拉齐批 B11 闸：禅模式（布局级收四区 chrome）——
 *  ① 双 Esc 算子（窗内连击＝退／首击＝记／超窗＝重记）；
 *  ② 接线源码钉（命令在册带勾态／ctx 两臂／四区渲染覆盖／Esc capture／档读写／标题栏保留）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { isDoubleEsc, ZEN_ESC_WINDOW_MS, ZEN_LS_KEY } from '../../src/app/zenMode';

describe('B11 ①：双 Esc 算子', () => {
  it('窗内连击＝退；首击（prev=-1）＝记', () => {
    expect(isDoubleEsc(-1, 100)).toBe(false);
    expect(isDoubleEsc(100, 100 + ZEN_ESC_WINDOW_MS)).toBe(true);
    expect(isDoubleEsc(100, 100 + ZEN_ESC_WINDOW_MS - 1)).toBe(true);
  });
  it('超窗＝重记（两次慢按⛔ 误退）', () => {
    expect(isDoubleEsc(100, 100 + ZEN_ESC_WINDOW_MS + 1)).toBe(false);
    expect(isDoubleEsc(0, 10_000)).toBe(false);
  });
});

describe('B11 ②：接线源码钉', () => {
  it('命令在册（勾态＋菜单位＋⛔ 键位——chord 诚实不挂）', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'view.zenMode'");
    expect(defs).toContain('isChecked: (ctx) => ctx.zenMode,');
    expect(defs).toContain('run: (ctx) => ctx.toggleZen(),');
    // 钉住「不挂键位」口径：view.zenMode 段内不许出现 keybinding
    const seg = defs.slice(defs.indexOf("id: 'view.zenMode'"), defs.indexOf('run: (ctx) => ctx.toggleZen(),'));
    expect(seg).not.toContain('keybinding');
  });
  it('ctx 两臂（读数＋toggle）', () => {
    const reg = readFile('src/app/commands/registry.ts');
    expect(reg).toContain('zenMode: boolean;');
    expect(reg).toContain('toggleZen(): void;');
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('zenMode: zen,');
    expect(shell).toContain('toggleZen: () => setZen((v) => !v),');
  });
  it('四区渲染覆盖（⛔ 拿布局态开刀）＋标题栏保留', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, '活动栏').toContain('{!zen && (');
    expect(shell, '侧栏').toContain('{sideOpen && !zen && (');
    expect(shell, '底面板').toContain('{panelOpen && !zen && (');
    expect(shell, '状态栏').toContain('<footer className="ide-statusbar"');
    expect(shell, '根锚').toContain("data-workbench-zen={zen ? '' : undefined}");
    // 标题栏无条件渲染（⛔ 被 zen 覆盖——窗口控制在里头）
    const titleSeg = shell.slice(shell.indexOf('<TitleBar'), shell.indexOf('<TitleBar') + 120);
    expect(titleSeg).not.toContain('zen');
  });
  it('Esc Esc capture＋档读写', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain("e.key !== 'Escape' || !zenRef.current");
    expect(shell).toContain("window.addEventListener('keydown', onKey, true)");
    expect(shell).toContain('useState(readZenPref)');
    expect(shell).toContain('writeZenPref(zen)');
    expect(ZEN_LS_KEY).toBe('vvh.wb.zen');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'切换禅模式':");
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
