/**
 * UI 拉齐批 B40 闸：问题面板行复制——
 *  ① rowClipboardText（[severity] path:line message／line null 不带行尾⛔ 编 ':?'／severity 词走 t）；
 *  ② 接线钉（BottomPanel 行尾复制钮＝copyText 同源 ExplorerOps／止冒泡⛔ 复制变跳行／失败照实说）＋
 *     样式锚＋en 键。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rowClipboardText, type PanelRow } from '../../src/app/problemsView';
import { setLocaleForTest } from '../../src/i18n';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

const row: PanelRow = { path: 'rtl/uart_tx.v', line: 42, message: "signal 'clk' undriven", severity: 'error', source: 'log' };

describe('B40 ①：rowClipboardText', () => {
  it('[severity] path:line message 全形', () => {
    expect(rowClipboardText(row)).toBe("[错误] rtl/uart_tx.v:42 signal 'clk' undriven");
  });
  it('line null＝不带行尾（⛔ 编 :null/:?）；warning 词面', () => {
    expect(rowClipboardText({ ...row, line: null, severity: 'warning' })).toBe("[警告] rtl/uart_tx.v signal 'clk' undriven");
  });
  it('en 档 severity 词面同步（t 同源——⛔ 硬中文）', () => {
    setLocaleForTest('en');
    expect(rowClipboardText(row)).toBe("[Error] rtl/uart_tx.v:42 signal 'clk' undriven");
    setLocaleForTest('zh-CN');
  });
});

describe('B40 ②：接线钉', () => {
  const bp = readFile('src/app/BottomPanel.tsx');
  it('行尾复制钮＝rowClipboardText 内容＋copyText 同源（B5a/B30 先例⛔ 第二份写法）', () => {
    expect(bp).toContain("import { copyText } from './ExplorerOps';");
    expect(bp).toContain('void copyText(rowClipboardText(r))');
    expect(bp).toContain('data-workbench-problem-copy');
  });
  it('止冒泡（行点击跳源码不被抢）＋失败 error notice（⛔ 装成功）', () => {
    expect(bp).toContain('e.stopPropagation();');
    expect(bp).toContain("showNotice(t('没能写进剪贴板：{msg}', { msg: errorText(err) }), { severity: 'error' })");
  });
  it('样式锚＋en 键', () => {
    const css = readFile('src/app/ide.css');
    expect(css).toContain('.vv-bp-row-copy {');
    expect(css).toContain('.vv-bp-row:hover .vv-bp-row-copy');
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'复制这条问题': 'Copy this problem',");
  });
});
