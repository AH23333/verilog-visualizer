/**
 * UI 拉齐批 B28 闸：面包屑显隐 toggle——
 *  ① 档读写与 toggle 算子（缺档 true／toggle 写档翻面／广播 notifyFocus）；
 *  ② 接线钉（命令带勾态⛔ 键位／ctx 两臂／SourcePanel 显隐渲染期读档＋广播拍订阅／i18n 键）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  readBreadcrumbsPref, writeBreadcrumbsPref, toggleBreadcrumbs,
} from '../../src/app/editorActions';
import { subscribeFocus } from '../../src/app/workbenchFocus';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => store.clear(),
  key: () => null,
  get length() { return store.size; },
};

beforeEach(() => store.clear());

describe('B28 ①：档读写与 toggle 算子', () => {
  it('缺档＝null（渲染 fallback true〔VS Code 缺省开〕）；写读闭环', () => {
    expect(readBreadcrumbsPref()).toBeNull();
    writeBreadcrumbsPref(false);
    expect(readBreadcrumbsPref()).toBe(false);
  });
  it('toggle＝写档翻面＋notifyFocus 广播（SourcePanel 同拍重渲染读新档）', () => {
    let ticks = 0;
    const off = subscribeFocus(() => { ticks += 1; });
    toggleBreadcrumbs();
    expect(readBreadcrumbsPref()).toBe(false);   // 缺档 true→false
    expect(ticks).toBe(1);
    toggleBreadcrumbs();
    expect(readBreadcrumbsPref()).toBe(true);
    expect(ticks).toBe(2);
    off();
    toggleBreadcrumbs();
    expect(ticks).toBe(2);   // 退订后不再派
  });
});

describe('B28 ②：接线钉', () => {
  it('命令带勾态（⛔ 键位——VS Code breadcrumbs.enabled 也无默认键）', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'view.toggleBreadcrumbs'");
    expect(defs).toContain('isChecked: (ctx) => ctx.breadcrumbsOn?.(),');   // R666y（c22）：现读函数形（⛔ 快照停旧账）
    expect(defs).toContain('run: (ctx) => ctx.toggleBreadcrumbs(),');
    const seg = defs.slice(defs.indexOf("id: 'view.toggleBreadcrumbs'"), defs.indexOf('run: (ctx) => ctx.toggleBreadcrumbs(),'));
    expect(seg).not.toContain('keybinding');
    const reg = readFile('src/app/commands/registry.ts');
    expect(reg).toContain('breadcrumbsOn: () => boolean;');
    expect(reg).toContain('toggleBreadcrumbs(): void;');
  });
  it('SourcePanel 显隐渲染期读档＋广播拍订阅', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, '显隐读档').toContain('{(readBreadcrumbsPref() ?? true) && (');
    expect(shell, '广播拍').toContain('useEffect(() => subscribeFocus(bumpCursor), []);');
    expect(shell, 'ctx 读数').toContain('breadcrumbsOn: () => readBreadcrumbsPref() ?? true,');
    expect(shell, 'ctx 臂').toContain('toggleBreadcrumbs: () => toggleBreadcrumbs(),');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'切换面包屑':");
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
