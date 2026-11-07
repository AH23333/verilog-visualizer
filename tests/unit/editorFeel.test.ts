/**
 * UI 拉齐批 B13 闸：编辑器内核手感包——
 *  ① 档读写与 toggle 算子（缩进参考线／黏着滚动：缺档缺省开、读档切、无编辑器照记档、在场广播）；
 *  ② 建格选项族源码钉（手感选项显式写死⛔ 吃 Monaco 缺省漂移）；
 *  ③ 接线源码钉（命令在册／ctx 两臂／EditorOptions 扩字段／object 型 option 整颗替换带齐 bracketPairs）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  readIndentGuidesPref, writeIndentGuidesPref, readStickyScrollPref, writeStickyScrollPref,
  toggleIndentGuides, toggleStickyScroll,
} from '../../src/app/editorActions';
import {
  registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel,
} from '../../src/app/workbenchFocus';

/** localStorage 桩（node 无真身——读写闭环要真走一遍）。 */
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

describe('B13 ①：档读写与 toggle 算子', () => {
  it('缺档＝null（建格 fallback true）；写读闭环', () => {
    expect(readIndentGuidesPref()).toBeNull();
    expect(readStickyScrollPref()).toBeNull();
    writeIndentGuidesPref(false);
    writeStickyScrollPref(true);
    expect(readIndentGuidesPref()).toBe(false);
    expect(readStickyScrollPref()).toBe(true);
  });
  it('toggle：缺档从 true 切到 false 并记档（无编辑器在场也照记）', () => {
    toggleIndentGuides();
    expect(readIndentGuidesPref()).toBe(false);
    toggleStickyScroll();
    expect(readStickyScrollPref()).toBe(false);
    toggleIndentGuides();   // 再切回
    expect(readIndentGuidesPref()).toBe(true);
  });
  it('toggle：在场源码格收广播（updateAllEditorOptions 真派到臂）', () => {
    const got: Array<Record<string, unknown>> = [];
    registerSourceEditor('src:t.v', {
      path: () => 't.v', selection: () => null,
      readOptions: () => ({ wordWrap: 'off', minimap: true, fontSize: 14, indentGuides: true, stickyScroll: true, renderWhitespace: false, columnSelection: false, lineHeight: 19, fontFamily: 'Consolas' }),
      updateOptions: (o) => { got.push(o); },
    });
    setActiveSourcePanel('src:t.v');
    try {
      toggleStickyScroll();   // 读活动格 true → 切 false
      expect(got).toEqual([{ stickyScroll: false }]);
      expect(readStickyScrollPref()).toBe(false);
      toggleIndentGuides();
      expect(got[1]).toEqual({ indentGuides: false });
    } finally {
      unregisterSourceEditor('src:t.v');
    }
  });
});

describe('B13 ②：建格选项族源码钉（显式写死⛔ 缺省漂移）', () => {
  it('手感八颗全在建格选项里', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    const seg = shell.slice(shell.indexOf('monaco.editor.create(host,'), shell.indexOf('});', shell.indexOf('monaco.editor.create(host,')));
    for (const pin of [
      "renderLineHighlight: 'all'",
      'bracketPairColorization: { enabled: true }',
      'guides: { indentation: readIndentGuidesPref() ?? true, bracketPairs: true }',
      "matchBrackets: 'always'",
      'folding: true',
      "showFoldingControls: 'mouseover'",
      "occurrencesHighlight: 'singleFile'",
      'selectionHighlight: true',
      'stickyScroll: { enabled: readStickyScrollPref() ?? true }',
    ]) {
      expect(seg.includes(pin), `建格选项钉：${pin}`).toBe(true);
    }
  });
});

describe('B13 ③：接线源码钉', () => {
  it('命令在册＋ctx 两臂', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'editor.toggleIndentGuides'");
    expect(defs).toContain("id: 'editor.toggleStickyScroll'");
    const reg = readFile('src/app/commands/registry.ts');
    expect(reg).toContain('toggleIndentGuides(): void;');
    expect(reg).toContain('toggleStickyScroll(): void;');
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('toggleIndentGuides: () => toggleIndentGuides(),');
    expect(shell).toContain('toggleStickyScroll: () => toggleStickyScroll(),');
  });
  it('EditorOptions 扩字段＋updateOptions 整颗替换带齐 bracketPairs', () => {
    const wf = readFile('src/app/workbenchFocus.ts');
    expect(wf).toContain('indentGuides: boolean; stickyScroll: boolean');
    const shell = readFile('src/app/IdeShell.tsx');
    // object 型 option 整颗替换——⛔ 丢 bracketPairs（掉回缺省 false 的新病）
    expect(shell).toContain('guides: { indentation: o.indentGuides, bracketPairs: true }');
    expect(shell).toContain('stickyScroll: { enabled: o.stickyScroll }');
    expect(shell).toContain('indentGuides: ed.getOption(monaco.editor.EditorOption.guides).indentation');
    expect(shell).toContain('stickyScroll: ed.getOption(monaco.editor.EditorOption.stickyScroll).enabled');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'切换缩进参考线':");
    expect(en).toContain("'切换黏着滚动':");
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
