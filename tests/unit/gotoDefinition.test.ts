/**
 * UI 拉齐批 B33 闸：转到定义——
 *  ① 取词（wordAt：词中/词首/词尾右缘缝向左吃/空白 null/$与数字/越界 null）；
 *  ② 查表（lookupDefinition：精确名——⛔ 子串假跳；同名多份全交）；
 *  ③ 接线钉（provider 双语言／B25 索引台账同源／vv-src uri 铸法／opener 收端走 ideBus／⛔ addPanel）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wordAt, lookupDefinition } from '../../src/app/gotoDefinition';
import type { ProjectSymbol } from '../../src/app/projectSymbols';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

describe('B33 ①：取词（wordAt）', () => {
  it('词中/词首列＝全词（左右延展吃全）', () => {
    // '  module uart_tx ('：module＝列 3–8，uart_tx＝列 10–16
    expect(wordAt('  module uart_tx (', 12)).toEqual({ word: 'uart_tx', start: 9, end: 15 });
    expect(wordAt('  module uart_tx (', 10)).toEqual({ word: 'uart_tx', start: 9, end: 15 });
    expect(wordAt('  module uart_tx (', 5)).toEqual({ word: 'module', start: 2, end: 7 });
  });
  it('右缘缝＝向左吃一格（F12 按在词尾的常态）', () => {
    expect(wordAt('foo bar', 7)).toEqual({ word: 'bar', start: 4, end: 6 });   // 列 7＝'r' 右缝
    expect(wordAt('foo + bar', 4)).toEqual({ word: 'foo', start: 0, end: 2 });  // 列 4＝'o' 右缝
  });
  it('空白/运算符上＝null（诚实无词）；越界＝null', () => {
    expect(wordAt('foo + bar', 5)).toBeNull();    // 空格上
    expect(wordAt('foo + bar', 6)).toBeNull();    // '+' 上（左右都非标识符）
    expect(wordAt('', 1)).toBeNull();
    expect(wordAt('ab', 9)).toBeNull();
  });
  it('$与数字与下划线都是词字符（Verilog 域）', () => {
    expect(wordAt('$display x2_t', 3)).toEqual({ word: '$display', start: 0, end: 7 });
    expect(wordAt('$display x2_t', 12)).toEqual({ word: 'x2_t', start: 9, end: 12 });
  });
});

describe('B33 ②：查表（lookupDefinition）', () => {
  const idx: ProjectSymbol[] = [
    { name: 'uart_tx', path: 'rtl/uart_tx.v', line: 1 },
    { name: 'uart_tx2', path: 'rtl/uart_tx2.v', line: 1 },
    { name: 'uart_tx', path: 'legacy/uart_tx.v', line: 3 },   // 同名第二份＝全交
  ];
  it('精确名查——⛔ 子串把 uart_tx 查成 uart_tx2（假跳）', () => {
    const hits = lookupDefinition(idx, 'uart_tx');
    expect(hits).toEqual([idx[0], idx[2]]);
  });
  it('查无＝空数组（壳侧交 Monaco 零命中链）', () => {
    expect(lookupDefinition(idx, 'nope')).toEqual([]);
  });
});

describe('B33 ③：接线钉（loadMonaco in IdeShell）', () => {
  const shell = readFile('src/app/IdeShell.tsx');
  it('provider 双语言＋算子同源 gotoDefinition', () => {
    expect(shell).toContain("import { wordAt, lookupDefinition } from './gotoDefinition';");
    expect(shell).toContain("monaco.languages.registerDefinitionProvider('verilog', definitionProvider);");
    expect(shell).toContain("monaco.languages.registerDefinitionProvider('systemverilog', definitionProvider);");
  });
  it('数据源＝B25 台账同一颗（⛔ 第二套扫盘链）', () => {
    expect(shell).toContain('const idx = await ensureSymbolIndex(async () => {');
    expect(shell).toContain('const scan = await walkQuickOpenFiles((p) => bridgeChildrenOf(p), {});');
    expect(shell).toContain('buildSymbolIndex(scan.files, async (rel) => (await bridgeReadSource(rel)).content)');
  });
  it('位置铸 vv-src uri＋opener 收端走 ideBus（⛔ 自己 addPanel）', () => {
    expect(shell).toContain("monaco.Uri.from({ scheme: 'vv-src', path: `/${h.path}` })");
    expect(shell).toContain('monaco.editor.registerEditorOpener({');
    expect(shell).toContain("if (resource.scheme !== 'vv-src') return false;");
    expect(shell).toContain("requestIdeOpen({ kind: 'src', path: rel, line });");
    const seg = shell.slice(shell.indexOf('openCodeEditor:'), shell.indexOf('openCodeEditor:') + 600);
    expect(seg, 'opener 体内⛔ 自己拼 addPanel（开格走 openSource 主人）').not.toContain('addPanel(');
  });
});
