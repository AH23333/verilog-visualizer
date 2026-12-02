/**
 * R666y（c22）：Appearance 五颗 checked 勾态＝单主人读数臂（c19 在册「state-reader 另批」转正批）。
 * 定罪背景：c19 普查挂菜单时读数臂不在册＝⛔ 假勾照实无形；本批五 state 函数进 editorActions
 * （真源序＝活动格 resolved options → localStorage 档 → VS Code 缺省档），toggleX 改吃 stateX
 * （⛔ 两条判据线——勾态与翻档必须同一颗主人），ctx 五可选读数 + IdeShell 渲染期现读接线。
 * ① 五 state 缺省档（无格无档：minimap/缩进线/黏着滚动＝true、空白/换行＝false）；
 * ② 档层优先序（无活动格读 localStorage；坏档回缺省）；
 * ③ 单主人：toggle 前后 state 必翻转（活动格形＋全局档无格形两路）；
 * ④ 名册挂臂：五颗 isChecked 在册・假 ctx（读数缺席）投影 checked=false——⛔ 缺席假勾；
 * ⑤ 接线钉：五 state import・ctx 五臂・⛔ definitions 直接 import editorActions（纯层纪律）。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  wordWrapState, minimapState, indentGuidesState, stickyScrollState, renderWhitespaceState,
  toggleWordWrap, toggleMinimap, toggleRenderWhitespace,
} from '../../src/app/editorActions';
import { registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel } from '../../src/app/workbenchFocus';
import { registerCommands, resetCommandsForTest, menuProjections, type CommandContext } from '../../src/app/commands/registry';
import { IDE_COMMANDS } from '../../src/app/commands/definitions';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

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
});
afterEach(() => {
  unregisterSourceEditor('src:y1');
  if (saved === undefined) delete (globalThis as Record<string, unknown>).localStorage;
  else (globalThis as Record<string, unknown>).localStorage = saved;
  resetCommandsForTest();
});

const opts = () => ({
  wordWrap: 'off' as 'on' | 'off', minimap: true, fontSize: 14, indentGuides: true,
  stickyScroll: true, renderWhitespace: false, columnSelection: false,
  lineHeight: 19, fontFamily: 'Consolas',
});
const attach = (over: Partial<ReturnType<typeof opts>> = {}) => {
  const o = { ...opts(), ...over };
  registerSourceEditor('src:y1', {
    path: () => 'a.v', selection: () => null,
    readOptions: () => ({ ...o }),
    updateOptions: (n) => { Object.assign(o, n); },
  });
  setActiveSourcePanel('src:y1');
  return o;
};

describe('R666y ①：五 state 缺省档（无格无档＝VS Code 口径）', () => {
  it('① minimap/缩进线/黏着滚动缺省开・空白/换行缺省关', () => {
    expect(minimapState()).toBe(true);
    expect(indentGuidesState()).toBe(true);
    expect(stickyScrollState()).toBe(true);
    expect(renderWhitespaceState()).toBe(false);
    expect(wordWrapState()).toBe(false);   // 没有活动源码格＝如实 false（那颗 toggle 本来也拒）
  });
});

describe('R666y ②：档层优先序', () => {
  it('② 无活动格读 localStorage・写档即换・活动格压过档', () => {
    (globalThis as Record<string, unknown>).localStorage as { _map: Map<string, string> };
    const st = (globalThis as Record<string, unknown>).localStorage as unknown as { setItem(k: string, v: string): void };
    st.setItem('vvh.wb.minimap', '0');
    expect(minimapState(), '② 关档上屏').toBe(false);
    st.setItem('vvh.wb.minimap', 'yes');
    expect(minimapState(), '② 坏档回缺省（⛔ 编一档）').toBe(true);
    st.setItem('vvh.wb.minimap', '0');
    attach({ minimap: true });
    expect(minimapState(), '② 活动格 resolved 压过档').toBe(true);
  });
});

describe('R666y ③：单主人（勾态与翻档同一颗）', () => {
  it('③ toggle 前后 state 必翻转——活动格路', () => {
    attach({ minimap: false });
    expect(minimapState()).toBe(false);
    toggleMinimap();
    expect(minimapState(), '③ toggle 后勾态跟翻').toBe(true);
    toggleMinimap();
    expect(minimapState()).toBe(false);
  });
  it('③ 无格全局档路同主人（空白字符缺省 false 起跳）', () => {
    expect(renderWhitespaceState()).toBe(false);
    toggleRenderWhitespace();
    expect(renderWhitespaceState(), '③ 档写回即读').toBe(true);
  });
  it('③ wordWrap 按格：on 档＝true・toggle 后 off', () => {
    attach({ wordWrap: 'on' });
    expect(wordWrapState()).toBe(true);
    toggleWordWrap();
    expect(wordWrapState(), '③ per-editor 同主人').toBe(false);
  });
});

describe('R666y ④：名册挂臂＋投影', () => {
  it('④ 五颗 isChecked 在册・假 ctx 投影 checked=false（⛔ 缺席假勾）', () => {
    registerCommands(IDE_COMMANDS);
    for (const id of ['editor.toggleWordWrap', 'editor.toggleMinimap', 'editor.toggleIndentGuides', 'editor.toggleStickyScroll', 'editor.toggleRenderWhitespace']) {
      expect(IDE_COMMANDS.find((x) => x.id === id)?.isChecked, `④ ${id}`).toBeTypeOf('function');
    }
    const noCtx = {} as CommandContext;
    const items = menuProjections('view', noCtx);
    const mm = items.find((x) => x.label && /缩略图/.test(x.label));
    expect(mm, '④ 缩略图行在册').toBeTruthy();
    expect(mm?.checked, '④ 读数缺席＝false 不假勾').toBe(false);
  });
  it('④ 带值 ctx 投影 true（minimapOn 现读函数开＝true 行上勾・renderWhitespace 开单现读）', () => {
    registerCommands(IDE_COMMANDS);
    const ctx = { minimapOn: () => true, renderWhitespaceOn: () => false } as CommandContext;
    const items = menuProjections('view', ctx);
    const mm = items.find((x) => /缩略图/.test(x.label ?? ''));
    const ws = items.find((x) => /空白/.test(x.label ?? ''));
    expect(mm?.checked, '④ 开＝上勾').toBe(true);
    expect(ws?.checked, '④ 关＝不上勾').toBe(false);
    // 现读钉：同 ctx 二次投影——函数换返回值即换勾态（⛔ 首投影快照定死＝旧 boolean 案）
    let live = false;
    const liveCtx = { minimapOn: () => live } as CommandContext;
    expect(menuProjections('view', liveCtx).find((x) => /缩略图/.test(x.label ?? ''))?.checked).toBe(false);
    live = true;
    expect(menuProjections('view', liveCtx).find((x) => /缩略图/.test(x.label ?? ''))?.checked, '④ 开单那刻现读').toBe(true);
  });
});

describe('R666y ⑤：接线与纯层纪律', () => {
  it('⑤ IdeShell 五臂接线（现读函数形・⛔ 调用快照）・definitions ⛔ 直 import editorActions', () => {
    const shell = read('src/app/IdeShell.tsx');
    for (const arm of ['wordWrapOn: wordWrapState,', 'minimapOn: minimapState,', 'indentGuidesOn: indentGuidesState,', 'stickyScrollOn: stickyScrollState,', 'renderWhitespaceOn: renderWhitespaceState,']) {
      expect(shell, `⑤ ${arm}`).toContain(arm);
    }
    expect(shell, '⑤ ⛔ 快照形复活').not.toMatch(/minimapOn: minimapState\(\)/);
    expect(read('src/app/commands/definitions.ts'), '⑤ 名册纯层⛔ 运行时 import').not.toMatch(/from ['"][^'"]*editorActions['"]/);
  });
  it('⑥ 四全局 toggle 写档后必 notifyFocus 广播（⛔ 壳 ctx 读旧档＝点了不更新二真源形）', () => {
    const src = read('src/app/editorActions.ts');
    const body = (fn: string) => {
      const i = src.indexOf(`export function ${fn}`);
      return src.slice(i, src.indexOf('\n}', i));
    };
    for (const fn of ['toggleMinimap', 'toggleIndentGuides', 'toggleStickyScroll', 'toggleRenderWhitespace']) {
      expect(body(fn), `⑥ ${fn} 广播拍`).toContain('notifyFocus()');
    }
  });
});
