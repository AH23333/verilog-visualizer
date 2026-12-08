/**
 * UI 拉齐批 B17 闸：状态栏右簇三小件——
 *  ① 台账三臂（insertSpaces/eol/setEol 现读现切＋选中字符数现问——假臂注册真跑）；
 *  ② StatusBar 源码钉（选中计数尾／单位分流／EOL 件隐现与点击主人）；
 *  ③ editorPrefs 钉（EOL 快选⛔ 记档——EOL 是文档属性不是偏好）＋SourcePanel 注册钉＋i18n 键。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel,
  currentFocusSelectionLength, currentFocusInsertSpaces, currentFocusEol, setFocusEol,
} from '../../src/app/workbenchFocus';

afterEach(() => unregisterSourceEditor('src:t.v'));

describe('B17 ①：台账三臂', () => {
  const register = () => {
    const calls: string[] = [];
    registerSourceEditor('src:t.v', {
      path: () => 't.v',
      selection: () => ({ startLine: 1, endLine: 2, text: 'abcde', truncated: false }),
      insertSpaces: () => false,
      eol: () => 'LF',
      setEol: (next) => { calls.push(next); },
    });
    setActiveSourcePanel('src:t.v');
    return calls;
  };
  it('选中字符数＝selection.text.length（无源码格/空选区＝0）', () => {
    expect(currentFocusSelectionLength()).toBe(0);   // 无注册格
    register();
    expect(currentFocusSelectionLength()).toBe(5);
  });
  it('75-1：大选区走原始长度臂（⛔ 被 2000 正文帽截断）', () => {
    registerSourceEditor('src:big.v', {
      path: () => 'big.v',
      selection: () => ({ startLine: 1, endLine: 999, text: 'x'.repeat(2000), truncated: true }),
      selectionLength: () => 12345,
    });
    setActiveSourcePanel('src:big.v');
    expect(currentFocusSelectionLength()).toBe(12345);
    unregisterSourceEditor('src:big.v');
    setActiveSourcePanel('');
  });
  it('insertSpaces/eol 现读＋setEol 派到臂', () => {
    const calls = register();
    expect(currentFocusInsertSpaces()).toBe(false);
    expect(currentFocusEol()).toBe('LF');
    expect(setFocusEol('CRLF')).toBe(true);
    expect(calls).toEqual(['CRLF']);
  });
  it('臂缺席＝null/false 照实缺席（⛔ 编一档）', () => {
    registerSourceEditor('src:t.v', { path: () => 't.v', selection: () => null });
    setActiveSourcePanel('src:t.v');
    expect(currentFocusInsertSpaces()).toBeNull();
    expect(currentFocusEol()).toBeNull();
    expect(setFocusEol('LF')).toBe(false);
  });
});

describe('B17 ②：StatusBar 源码钉', () => {
  it('选中计数尾（隐现同源）＋单位分流＋EOL 件', () => {
    const sb = readFile('src/app/StatusBar.tsx');
    expect(sb, '选中计数尾').toContain("t('行 {line}，列 {column}（选中 {n}）'");
    expect(sb, '计数真源').toContain('currentFocusSelectionLength()');
    expect(sb, '单位分流').toContain("spaces === false ? t('制表符：{n}'");
    expect(sb, 'EOL 件锚').toContain('data-workbench-status-eol');
    expect(sb, 'EOL 点击主人').toContain('onClick={() => { void pickEolInteractive(); }}');
  });
});

describe('B17 ③：流程与注册钉', () => {
  it('EOL 快选⛔ 记档（文档属性不是偏好——⛔ 长出全局档）', () => {
    const ep = readFile('src/app/editorPrefs.ts');
    expect(ep).toContain('export async function pickEolInteractive');
    expect(ep).toContain("setFocusEol(sel.id as 'LF' | 'CRLF', targetId)");
    // 区段＝pickEolInteractive 函数体（起戳到下一节注释——B21 缩进单位段有自己的档〔insertSpaces 合法〕，⛔ 误伤）
    const start = ep.indexOf('export async function pickEolInteractive');
    const seg = ep.slice(start, ep.indexOf('// ── B21'));
    expect(seg).not.toContain('localStorage');   // EOL 段内⛔ 写档
    expect(seg).not.toContain('Pref');
  });
  it('SourcePanel 注册三臂＋setEOL 真编辑（EndOfLineSequence 真枚举）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('insertSpaces: () => ed?.getModel()?.getOptions().insertSpaces ?? null');
    expect(shell).toContain("e === '\\r\\n' ? 'CRLF' as const : 'LF' as const");
    expect(shell).toContain('monaco.editor.EndOfLineSequence.CRLF');
    expect(shell).toContain('monaco.editor.EndOfLineSequence.LF');
    // 75-1：状态栏计数走原始长度臂（⛔ 从 2000 帽后的 selection().text 量）
    expect(shell).toContain('selectionLength: () =>');
    expect(shell).toContain('model.getValueLengthInRange(sel)');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ['行 {line}，列 {column}（选中 {n}）', '制表符：{n}', '选择行尾序列']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
