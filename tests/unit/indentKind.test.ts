/**
 * UI 拉齐批 B21 闸：缩进单位切换——
 *  ① 台账臂（setFocusInsertSpaces 派到臂／臂缺席 false⛔ 无声失败）；
 *  ② 档读写（'0'/'1'/脏值 null）＋命令在册（⛔ 键位——VS Code 原命令无默认键）；
 *  ③ 接线钉（SourcePanel 切臂只改选项⛔ 转写／建格铺档／i18n 键）。
 */
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel, setFocusInsertSpaces,
} from '../../src/app/workbenchFocus';
import { readInsertSpacesPref, writeInsertSpacesPref } from '../../src/app/editorPrefs';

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
afterEach(() => unregisterSourceEditor('src:t.v'));

describe('B21 ①：台账臂', () => {
  it('setFocusInsertSpaces 派到臂（true/false 原样递）；臂缺席＝false', () => {
    expect(setFocusInsertSpaces(false)).toBe(false);   // 无注册格
    const got: boolean[] = [];
    registerSourceEditor('src:t.v', {
      path: () => 't.v', selection: () => null,
      insertSpaces: () => true,
      setInsertSpaces: (on) => { got.push(on); },
    });
    setActiveSourcePanel('src:t.v');
    expect(setFocusInsertSpaces(false)).toBe(true);
    expect(got).toEqual([false]);
  });
});

describe('B21 ②：档读写与命令', () => {
  it('缺档/脏值＝null（建格 fallback Monaco 缺省⛔ 编一档）；写读闭环', () => {
    expect(readInsertSpacesPref()).toBeNull();
    store.set('vvh.wb.insertSpaces', '布尔');
    expect(readInsertSpacesPref()).toBeNull();
    writeInsertSpacesPref(false);
    expect(readInsertSpacesPref()).toBe(false);
    writeInsertSpacesPref(true);
    expect(readInsertSpacesPref()).toBe(true);
  });
  it('命令在册（⛔ 键位——VS Code 原命令无默认键）', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'editor.changeIndentKind'");
    expect(defs).toContain('run: (ctx) => ctx.changeIndentKind(),');
    const seg = defs.slice(defs.indexOf("id: 'editor.changeIndentKind'"), defs.indexOf('run: (ctx) => ctx.changeIndentKind(),'));
    expect(seg).not.toContain('keybinding');
    const reg = readFile('src/app/commands/registry.ts');
    expect(reg).toContain('changeIndentKind(): void;');
  });
});

describe('B21 ③：接线钉', () => {
  it('SourcePanel 切臂只改选项（⛔ 转写存量）＋建格铺档', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, '切臂').toContain('setInsertSpaces: (on) => { ed?.getModel()?.updateOptions({ insertSpaces: on }); notifyFocus(); },');
    const seg = shell.slice(shell.indexOf('setInsertSpaces:'), shell.indexOf('setInsertSpaces:') + 200);
    expect(seg).not.toContain('setValue');   // ⛔ 转写文档（那是 Convert Indentation 另一块）
    expect(shell, '建格铺档').toContain('if (model0 && isPref !== null) model0.updateOptions({ insertSpaces: isPref });');
    expect(shell, 'ctx 臂').toContain('changeIndentKind: () => { void pickIndentKindInteractive(); },');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ['更改缩进单位…', '空格缩进', '制表符缩进', '选择缩进单位（影响新输入，不转写存量）']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
