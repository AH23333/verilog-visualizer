/**
 * UI 拉齐批 B7b 闸：编辑器命令族（自动换行/缩略图/字体缩放）——
 *  ① 档读（minimap '0'/'1'/缺档；fontZoom 整数夹紧 [-8,+12]、坏档回 0）；
 *  ② toggleWordWrap（按编辑器翻档——当前 on→off、off→on；无格＝诚实拒不动）；
 *  ③ toggleMinimap（全局档：所有注册格同改＋记档；缺席当前值读档再缺省 true）；
 *  ④ fontZoom（差值记档＋所有格字号＝14+差；0 颗在场也照记）；
 *  ⑤ 台账 options 两臂（readOptions/updateOptions 现读现写、updateAllEditorOptions 回执颗数）；
 *  ⑥ 壳接线源码钉（建格铺档／命令在册／Alt+Z）。
 * ⚠ localStorage 假桩每用例一换；台账格每用例收尾注销（⛔ 留脏账）。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  toggleWordWrap, toggleMinimap, fontZoom,
  readMinimapPref, writeMinimapPref, readFontZoom, writeFontZoom, BASE_FONT_SIZE,
  toggleRenderWhitespace, readRenderWhitespacePref,   // B47
} from '../../src/app/editorActions';
import {
  registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel,
  currentFocusOptions, updateAllEditorOptions,
} from '../../src/app/workbenchFocus';
import { clearAllNotices, getActiveNotices } from '../../src/app/noticeService';

const makeStorage = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
    _map: m,
  };
};
let saved: unknown;
beforeEach(() => {
  saved = (globalThis as Record<string, unknown>).localStorage;
  (globalThis as Record<string, unknown>).localStorage = makeStorage();
  clearAllNotices();
});
afterEach(() => {
  unregisterSourceEditor('src:w1');
  unregisterSourceEditor('src:w2');
  if (saved === undefined) delete (globalThis as Record<string, unknown>).localStorage;
  else (globalThis as Record<string, unknown>).localStorage = saved;
});

describe('B7b ①：档读', () => {
  it('minimap：缺档 null、“0”false、“1”true、写读回环', () => {
    expect(readMinimapPref()).toBeNull();
    writeMinimapPref(false);
    expect(readMinimapPref()).toBe(false);
    writeMinimapPref(true);
    expect(readMinimapPref()).toBe(true);
    ((globalThis as Record<string, unknown>).localStorage as { _map: Map<string, string> })._map.set('vvh.wb.minimap', 'yes');
    expect(readMinimapPref()).toBeNull();   // 坏档照实缺席（⛔ 编一档）
  });
  it('fontZoom：缺档 0、坏档 0、夹紧 [-8,+12]、写读回环', () => {
    expect(readFontZoom()).toBe(0);
    writeFontZoom(99);
    expect(readFontZoom()).toBe(12);   // 写进 99 读出夹回——夹紧是判据不是摆设
    writeFontZoom(-99);
    expect(readFontZoom()).toBe(-8);
    writeFontZoom(3);
    expect(readFontZoom()).toBe(3);
  });
});

describe('B7b ②：toggleWordWrap（按编辑器）', () => {
  it('无源码格＝诚实拒（不动任何格、warn 上屏）', () => {
    toggleWordWrap();
    expect(getActiveNotices().some((n) => n.severity === 'warn')).toBe(true);
  });
  it('当前 on→off、off→on（相对当前翻——⛔ 写死一档）', () => {
    const opts = { wordWrap: 'on' as 'on' | 'off', minimap: true, fontSize: 14, indentGuides: true, stickyScroll: true, renderWhitespace: false, columnSelection: false, lineHeight: 19, fontFamily: 'Consolas' };
    const writes: Partial<typeof opts>[] = [];
    registerSourceEditor('src:w1', {
      path: () => 'a.v', selection: () => null,
      readOptions: () => ({ ...opts }),
      updateOptions: (o) => { writes.push(o); Object.assign(opts, o); },
    });
    setActiveSourcePanel('src:w1');
    toggleWordWrap();
    expect(writes).toEqual([{ wordWrap: 'off' }]);
    toggleWordWrap();
    expect(writes).toEqual([{ wordWrap: 'off' }, { wordWrap: 'on' }]);
    unregisterSourceEditor('src:w1');
  });
});

describe('B7b ③：toggleMinimap（全局档）', () => {
  it('所有注册格同改＋记档（真源＝活动格当前值）', () => {
    const states = { w1: { minimap: true }, w2: { minimap: true } };
    const mk = (id: string, key: 'w1' | 'w2') => registerSourceEditor(id, {
      path: () => id + '.v', selection: () => null,
      readOptions: () => ({ wordWrap: 'off' as const, minimap: states[key].minimap, fontSize: 14, indentGuides: true, stickyScroll: true, renderWhitespace: false, columnSelection: false, lineHeight: 19, fontFamily: 'Consolas' }),
      updateOptions: (o) => { if (o.minimap !== undefined) states[key].minimap = o.minimap; },
    });
    mk('src:w1', 'w1'); mk('src:w2', 'w2');
    setActiveSourcePanel('src:w1');
    toggleMinimap();
    expect(states.w1.minimap).toBe(false);
    expect(states.w2.minimap).toBe(false);
    expect(readMinimapPref()).toBe(false);
    toggleMinimap();
    expect(states.w1.minimap).toBe(true);
    expect(readMinimapPref()).toBe(true);
    unregisterSourceEditor('src:w1'); unregisterSourceEditor('src:w2');
  });
  it('0 颗在场也照走（读档→翻→记档——全局档⛔ 拿没编辑器当失败）', () => {
    writeMinimapPref(true);
    toggleMinimap();   // 无注册格——读档 true→false 记档
    expect(readMinimapPref()).toBe(false);
  });
});

describe('B7b ④/⑤：fontZoom 与 options 两臂', () => {
  it('差值记档＋所有格字号＝基准 14＋差；updateAllEditorOptions 回执颗数', () => {
    const sizes = { w1: 14, w2: 14 };
    const mk = (id: string, key: 'w1' | 'w2') => registerSourceEditor(id, {
      path: () => id + '.v', selection: () => null,
      readOptions: () => ({ wordWrap: 'off' as const, minimap: true, fontSize: sizes[key], indentGuides: true, stickyScroll: true, renderWhitespace: false, columnSelection: false, lineHeight: 19, fontFamily: 'Consolas' }),
      updateOptions: (o) => { if (o.fontSize !== undefined) sizes[key] = o.fontSize; },
    });
    mk('src:w1', 'w1'); mk('src:w2', 'w2');
    fontZoom(1);
    expect(readFontZoom()).toBe(1);
    expect(sizes).toEqual({ w1: BASE_FONT_SIZE + 1, w2: BASE_FONT_SIZE + 1 });
    fontZoom(1);
    expect(sizes.w1).toBe(BASE_FONT_SIZE + 2);
    expect(updateAllEditorOptions({ minimap: true })).toBe(2);   // 回执真颗数
    unregisterSourceEditor('src:w1'); unregisterSourceEditor('src:w2');
    expect(updateAllEditorOptions({ minimap: true })).toBe(0);   // 0 也照实回
  });
  it('台账两臂：readOptions 现读、无臂照实 null', () => {
    registerSourceEditor('src:w1', { path: () => 'n.v', selection: () => null });
    setActiveSourcePanel('src:w1');
    expect(currentFocusOptions()).toBeNull();
    unregisterSourceEditor('src:w1');
  });
});

describe('B7b ⑥：壳接线源码钉', () => {
  it('建格铺档＋命令在册＋Alt+Z', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, '字号＝设置优先、缺席＝基准＋缩放差（⛔ 写死 14；B77 设置族对表）').toContain('fontSize: editorSettingsCurrent().fontSize ?? (BASE_FONT_SIZE + readFontZoom()),');
    expect(shell, '缩略图档缺席＝开（B77 设置优先同族对表）').toContain('minimap: { enabled: editorSettingsCurrent().minimap ?? readMinimapPref() ?? true },');
    expect(shell, 'readOptions 臂现读 Monaco resolved options').toContain('ed.getOption(monaco.editor.EditorOption.wordWrap)');
    expect(shell, 'updateOptions 臂增量写回').toContain('ed.updateOptions({');
    const defs = readFile('src/app/commands/definitions.ts');
    for (const id of ['editor.toggleWordWrap', 'editor.toggleMinimap', 'editor.fontZoomIn', 'editor.fontZoomOut']) {
      expect(defs, `命令在册：${id}`).toContain(`id: '${id}'`);
    }
    expect(defs, 'Alt+Z 键位（VS Code 自动换行同款）').toContain("keybinding: { base: 'Alt+Z' },");
  });
});

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}

describe('B47 ⑦：toggleRenderWhitespace（显示空白字符——toggleMinimap 同形）', () => {
  it('缺省 false（selection）→true（all）＋记档＋全格广播；再翻回', () => {
    const states = { w1: { renderWhitespace: false }, w2: { renderWhitespace: false } };
    const mk = (id: string, key: 'w1' | 'w2') => registerSourceEditor(id, {
      path: () => id + '.v', selection: () => null,
      readOptions: () => ({ wordWrap: 'off' as const, minimap: true, fontSize: 14, indentGuides: true, stickyScroll: true, renderWhitespace: states[key].renderWhitespace, columnSelection: false, lineHeight: 0, fontFamily: '' }),
      updateOptions: (o) => { if (o.renderWhitespace !== undefined) states[key].renderWhitespace = o.renderWhitespace; },
    });
    mk('src:w1', 'w1'); mk('src:w2', 'w2');
    setActiveSourcePanel('src:w1');
    toggleRenderWhitespace();
    expect(states.w1.renderWhitespace).toBe(true);
    expect(states.w2.renderWhitespace).toBe(true);
    expect(readRenderWhitespacePref()).toBe(true);
    toggleRenderWhitespace();
    expect(states.w1.renderWhitespace).toBe(false);
    expect(readRenderWhitespacePref()).toBe(false);
    unregisterSourceEditor('src:w1'); unregisterSourceEditor('src:w2');
  });
  it('接线钉：键/档缺省 false／Monaco 两档串映射（⛔ 布尔直塞）／建格铺档／命令在册⛔ 键位', () => {
    const actions = readFile('src/app/editorActions.ts');
    expect(actions).toContain("const WHITESPACE_KEY = 'vvh.wb.renderWhitespace';");
    expect(actions, '列选择缺省 false（88-1 读数臂）').toContain('return currentFocusOptions()?.columnSelection ?? readColumnSelectionPref() ?? false;');
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, '建格铺档（缺省 selection；B77 设置优先同族对表）').toContain("renderWhitespace: ((editorSettingsCurrent().renderWhitespace ?? readRenderWhitespacePref() ?? false) ? 'all' : 'selection'),");
    expect(shell, '读臂折布尔').toContain("renderWhitespace: ed.getOption(monaco.editor.EditorOption.renderWhitespace) === 'all',");
    expect(shell, '写臂映射两档串').toContain("renderWhitespace: o.renderWhitespace ? 'all' : 'selection'");
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'editor.toggleRenderWhitespace',");
    const seg = defs.slice(defs.indexOf("id: 'editor.toggleRenderWhitespace'"), defs.indexOf("id: 'editor.toggleRenderWhitespace'") + 320);
    expect(seg).not.toContain('keybinding');   // ⛔ 默认键（VS Code 也没给）
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'切换显示空白字符': 'Toggle Render Whitespace',");
  });
});
