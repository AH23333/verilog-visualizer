/**
 * UI 拉齐批 B18 闸：转到符号（Ctrl+Shift+O quickOutline）——
 *  ① 符号映射算子（range 整行／selectionRange 名子段／行文本缺席落行头／声明序保持）；
 *  ② provider 注册钉（两语言同颗／outlineRowsMemo 同源／kind 调用方传真枚举⛔ 硬编）；
 *  ③ 臂与命令钉（quickOutlineInFocus 真跑／scope:'local' 登记／ctx 诚实拒／i18n 键）。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { symbolsFromOutline } from '../../src/app/symbols';
import {
  registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel, quickOutlineInFocus,
} from '../../src/app/workbenchFocus';

afterEach(() => unregisterSourceEditor('src:t.v'));

describe('B18 ①：符号映射算子', () => {
  const lines = ['module top(clk, rst);', '  wire a;', 'endmodule', 'module sub();', 'endmodule'];
  const lineText = (ln: number) => lines[ln - 1] ?? null;
  it('range＝声明整行（1..行尾）；selectionRange＝名子段（indexOf+1 起）；detail/sKind 随行（B48）', () => {
    const syms = symbolsFromOutline([
      { name: 'top', line: 1, kind: 'module' },
      { name: 'sub', line: 4, kind: 'function' },
    ], lineText);
    expect(syms).toHaveLength(2);
    expect(syms[0].range).toEqual({ startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: lines[0].length + 1 });
    expect(syms[0].selectionRange).toEqual({ startLineNumber: 1, startColumn: 8, endLineNumber: 1, endColumn: 11 });   // 'top' 在列 8..10
    expect(syms[1].range.startLineNumber).toBe(4);
    expect(syms[1].detail).toBe('function');   // B48：detail＝族词面（⛔ 全员 module）
    expect(syms[1].sKind).toBe('function');
  });
  it('行文本缺席（脏态）＝selectionRange 落行头（⛔ 编列号）；行号超界 endColumn 夹 1', () => {
    const syms = symbolsFromOutline([{ name: 'ghost', line: 99, kind: 'module' }], lineText);
    expect(syms[0].range).toEqual({ startLineNumber: 99, startColumn: 1, endLineNumber: 99, endColumn: 1 });
    expect(syms[0].selectionRange).toEqual({ startLineNumber: 99, startColumn: 1, endLineNumber: 99, endColumn: 2 });
  });
  it('空清单＝空（provider 直挂 Monaco——⛔ 编一颗）', () => {
    expect(symbolsFromOutline([], lineText)).toEqual([]);
  });
});

describe('B18 ②：provider 注册钉', () => {
  it('两语言同颗＋outlineRowsMemo 同源＋kind 真枚举', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain("monaco.languages.registerDocumentSymbolProvider('verilog', symbolsProvider);");
    expect(shell).toContain("monaco.languages.registerDocumentSymbolProvider('systemverilog', symbolsProvider);");
    expect(shell, '解析同源（⛔ 第二份正则）').toContain('outlineRowsMemo(model.uri.toString(), model.getVersionId(), model.getValue())');
    expect(shell, 'kind 调用方传真枚举（⛔ 硬编序号）').toContain('monaco.languages.SymbolKind.Module');
    expect(shell, 'B48：族→SymbolKind 映射').toContain("s.sKind === 'function' ? monaco.languages.SymbolKind.Function");
    expect(shell).toContain('symbolsFromOutline(rows,');
  });
});

describe('B18 ③：臂与命令钉', () => {
  it('quickOutlineInFocus：有臂派到臂；无臂＝false（⛔ 无声失败）', () => {
    expect(quickOutlineInFocus()).toBe(false);
    let fired = 0;
    registerSourceEditor('src:t.v', { path: () => 't.v', selection: () => null, quickOutline: () => { fired += 1; } });
    setActiveSourcePanel('src:t.v');
    expect(quickOutlineInFocus()).toBe(true);
    expect(fired).toBe(1);
  });
  it('SourcePanel 臂真身（回焦＋trigger 内建命令）＋命令 scope:local 登记', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain("ed.trigger('keyboard', 'editor.action.quickOutline', null);");
    expect(shell).toContain("gotoSymbol: () => { if (!quickOutlineInFocus(activeDocPathForFallback())) showNotice(t('没有可用的活动源码格。')");
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'editor.gotoSymbol'");
    expect(defs).toContain("keybinding: { base: 'Mod+Shift+O' },");
    const seg = defs.slice(defs.indexOf("id: 'editor.gotoSymbol'"), defs.indexOf('run: (ctx) => ctx.gotoSymbol(),'));
    expect(seg).toContain("scope: 'local',");   // 真拦截在 Monaco——全局⛔ 拦（双触发弹两层）
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'转到符号…':");
    expect(en).toContain("'没有可用的活动源码格。':");
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
