/**
 * UI 拉齐批 B71 闸：编辑器基础体验盘点补齐——
 *  ① 列选择模式档读写与 toggle 算子（缺档缺省关〔VS Code 同缺省〕、读档切、无编辑器照记档、在场广播）；
 *  ② 建格选项族源码钉（multiCursorModifier 显式写死＋列选择铺档＋Ctrl+滚轮缩放接线〔capture 拦 wheel 驱 fontZoom，⛔ Monaco per-instance 原生项两颗真源打架〕）；
 *  ③ 命令在册钉（editor.fold/unfold〔VS Code 原键、scope local〕＋editor.toggleColumnSelection＋ctx 臂＋EditorOptions 扩字段）；
 *  ④ Monaco 原生读数钉（folding.js Ctrl+Shift+[/]、multicursor.js Ctrl+D、editorOptions.js 三缺省——
 *     「别假设自带＝能用」：原生件无配置面，钉的是上游默认没改、我们也没关掉）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  readColumnSelectionPref, writeColumnSelectionPref, toggleColumnSelection,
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

describe('B71 ①：列选择模式档读写与 toggle 算子', () => {
  it('缺档＝null（建格 fallback false）；写读闭环', () => {
    expect(readColumnSelectionPref()).toBeNull();
    writeColumnSelectionPref(true);
    expect(readColumnSelectionPref()).toBe(true);
    writeColumnSelectionPref(false);
    expect(readColumnSelectionPref()).toBe(false);
  });
  it('toggle：缺档从 false 切到 true 并记档（无编辑器在场也照记）', () => {
    toggleColumnSelection();
    expect(readColumnSelectionPref()).toBe(true);
    toggleColumnSelection();   // 再切回
    expect(readColumnSelectionPref()).toBe(false);
  });
  it('toggle：真源＝活动格当前值，所有注册格收广播', () => {
    const states = { w1: { columnSelection: false }, w2: { columnSelection: false } };
    const mk = (id: string, key: 'w1' | 'w2') => registerSourceEditor(id, {
      path: () => id + '.v', selection: () => null,
      readOptions: () => ({ wordWrap: 'off' as const, minimap: true, fontSize: 14, indentGuides: true, stickyScroll: true, renderWhitespace: false, columnSelection: states[key].columnSelection, lineHeight: 19, fontFamily: 'Consolas' }),
      updateOptions: (o) => { if (o.columnSelection !== undefined) states[key].columnSelection = o.columnSelection; },
    });
    mk('src:w1', 'w1'); mk('src:w2', 'w2');
    setActiveSourcePanel('src:w1');
    try {
      toggleColumnSelection();
      expect(states.w1.columnSelection).toBe(true);
      expect(states.w2.columnSelection).toBe(true);
      expect(readColumnSelectionPref()).toBe(true);
    } finally {
      unregisterSourceEditor('src:w1'); unregisterSourceEditor('src:w2');
    }
  });
});

describe('B71 ②：建格选项族源码钉', () => {
  const shell = readFile('src/app/IdeShell.tsx');
  const seg = shell.slice(shell.indexOf('monaco.editor.create(host,'), shell.indexOf('});', shell.indexOf('monaco.editor.create(host,')));
  it('多光标修饰键显式写死＝alt（⛔ 吃 Monaco 缺省漂移）', () => {
    expect(seg).toContain("multiCursorModifier: 'alt'");
  });
  it('列选择模式铺档（缺省 false＝VS Code 缺省）', () => {
    expect(seg).toContain('columnSelection: readColumnSelectionPref() ?? false');
  });
  it('Ctrl+滚轮缩放接线：capture 拦 wheel 驱 fontZoom（⛔ Monaco per-instance 原生项两颗真源）', () => {
    expect(shell).toContain('fontZoom(e.deltaY < 0 ? 1 : -1)');
    expect(shell).toContain("host.addEventListener('wheel', onWheelZoom, { capture: true, passive: false })");
    expect(shell).toContain("wheelOff = () => host.removeEventListener('wheel', onWheelZoom, true)");
    expect(shell).toContain('wheelOff?.();');
  });
});

describe('B71 ③：命令在册钉', () => {
  it('editor.fold/unfold（VS Code 原键、scope local）＋toggleColumnSelection', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'editor.fold',");
    expect(defs).toContain("base: 'Mod+Shift+['");
    expect(defs).toContain("id: 'editor.unfold',");
    expect(defs).toContain("base: 'Mod+Shift+]'");
    expect(defs).toContain("id: 'editor.toggleColumnSelection'");
    // 两颗 local 折叠键必须 scope local（⛔ 全局双绑＝按一次折两次）
    const foldSeg = defs.slice(defs.indexOf("id: 'editor.fold',"), defs.indexOf("id: 'editor.unfold',"));
    expect(foldSeg).toContain("scope: 'local'");
  });
  it('ctx 臂＋EditorOptions 扩字段＋建格两臂', () => {
    const reg = readFile('src/app/commands/registry.ts');
    expect(reg).toContain('toggleColumnSelection(): void;');
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('toggleColumnSelection: () => toggleColumnSelection(),');
    const wf = readFile('src/app/workbenchFocus.ts');
    expect(wf).toContain('columnSelection: boolean');
    expect(shell).toContain('columnSelection: ed.getOption(monaco.editor.EditorOption.columnSelection)');
    expect(shell).toContain('{ columnSelection: o.columnSelection }');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'折叠':");
    expect(en).toContain("'展开':");
    expect(en).toContain("'切换列选择模式':");
  });
});

describe('B71 ④：Monaco 原生读数钉（上游默认没改＝多光标/折叠/缩放那颗的基础事实）', () => {
  const folding = readFile('node_modules/monaco-editor/esm/vs/editor/contrib/folding/browser/folding.js');
  const multicursor = readFile('node_modules/monaco-editor/esm/vs/editor/contrib/multicursor/browser/multicursor.js');
  const options = readFile('node_modules/monaco-editor/esm/vs/editor/common/config/editorOptions.js');
  it('Ctrl+Shift+[/]＝editor.fold/unfold 原生绑定在册（scope local 的依据）', () => {
    expect(folding).toContain("id: 'editor.fold'");
    expect(folding).toContain('92 /* KeyCode.BracketLeft */');
    expect(folding).toContain("id: 'editor.unfold'");
    expect(folding).toContain('94 /* KeyCode.BracketRight */');
  });
  it('Ctrl+D＝addSelectionToNextFindMatch 原生绑定在册', () => {
    expect(multicursor).toContain("id: 'editor.action.addSelectionToNextFindMatch'");
    expect(multicursor).toContain('34 /* KeyCode.KeyD */');
  });
  it('三缺省读数：multiCursorModifier=alt、columnSelection=false、mouseWheelZoom=false', () => {
    expect(options).toContain("'multiCursorModifier', 'altKey'");
    expect(options).toContain("'columnSelection', false");
    expect(options).toContain("'mouseWheelZoom', false");
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
