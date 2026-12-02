/**
 * R667l（c34）：状态栏右侧四颗选择器（语言／缩进／行尾／编码）的当前值预选与还焦。
 *  ① 旧形开框恒高亮第一项——当前「空格：4」却选中「2 个空格」，回车会把文件改成 2；
 *  ② 鼠标点选择器后 Esc／选完，焦点被还回状态栏钮——VS Code 同款应回编辑器。
 * 尺法：quickInput 单例 headless 验 activeId；焦点行为走桌面 CDP 幕验（见 c34-progress.md）。
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  initialPickIndex, getActiveRequest, finishRequest,
} from '../../src/app/quickInput/quickInputService';
import {
  pickLanguageInteractive, pickTabSizeInteractive, pickEolInteractive, pickEncodingInteractive,
} from '../../src/app/editorPrefs';
import {
  registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel,
} from '../../src/app/workbenchFocus';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

describe('R667l ①：选择清单预选当前值（⛔ 默认第一项）', () => {
  it('initialPickIndex：命中 activeId 取该项下标；缺席/未设回 0', () => {
    const items = [{ id: '2' }, { id: '4' }, { id: '8' }];
    expect(initialPickIndex(items, '4')).toBe(1);
    expect(initialPickIndex(items, '8')).toBe(2);
    expect(initialPickIndex(items, '9')).toBe(0);
    expect(initialPickIndex(items)).toBe(0);
  });

  it('PickView 开框吃 activeId，并随 index 把活动行滚进视口', () => {
    const layer = read('src/app/quickInput/QuickInputLayer.tsx');
    expect(layer).toContain('useState(() => initialPickIndex(o.items, o.activeId))');
    expect(layer).toContain('scrollIntoView({ block: \'nearest\' })');
    expect(layer).toContain('ref={listRef} id="qi-list"');
  });

  it('四颗选择器都把当前值当 activeId 交给 showPick', () => {
    const prefs = read('src/app/editorPrefs.ts');
    expect(prefs.match(/activeId: cur \?\? undefined/g)?.length).toBe(3);   // 语言/行尾/编码
    expect(prefs).toContain('const activeId = cur === null ? curUnit : String(cur);');   // 缩进（R667n 单位＋宽度）
    expect(prefs).toContain('items, activeId });');
    expect(prefs).toContain("activeId: cur === true ? 'spaces' : cur === false ? 'tabs' : undefined,");
  });

  it('运行档：语言／缩进／行尾／编码各开框一次，activeId＝当前值', async () => {
    registerSourceEditor('src:l34', {
      path: () => 'l34.v', selection: () => null,
      language: () => 'systemverilog', setLanguage: vi.fn(),
      tabSize: () => 4, setTabSize: vi.fn(), insertSpaces: () => true,
      eol: () => 'CRLF', setEol: vi.fn(),
      encoding: () => 'utf-8-bom', setEncoding: vi.fn(),
    });
    setActiveSourcePanel('src:l34');
    const cases: Array<[string, () => Promise<void>, string]> = [
      ['language', pickLanguageInteractive, 'systemverilog'],
      ['tabsize', pickTabSizeInteractive, '4'],
      ['eol', pickEolInteractive, 'CRLF'],
      ['encoding', pickEncodingInteractive, 'utf-8-bom'],
    ];
    for (const [name, run, want] of cases) {
      const p = run();
      const req = getActiveRequest();
      expect(req?.kind, name).toBe('pick');
      if (req && req.kind === 'pick') expect(req.o.activeId, name).toBe(want);
      if (req) finishRequest(req, undefined);
      await p;
    }
    unregisterSourceEditor('src:l34');
  });
});

describe('R667l ②：四颗选择器鼠标点不抢焦', () => {
  const bar = read('src/app/StatusBar.tsx');
  const blocks = ['StatusLanguage', 'StatusTabSize', 'StatusEol', 'StatusEncoding'].map((name) => {
    const at = bar.indexOf(`export function ${name}`);
    const next = bar.indexOf('export function', at + 10);
    return [name, bar.slice(at, next)] as const;
  });

  it('共用 keepEditorFocus（只挡焦点不挡 click）', () => {
    expect(bar).toContain('const keepEditorFocus = (e: ReactMouseEvent<HTMLButtonElement>): void => { e.preventDefault(); };');
    for (const [name, block] of blocks) {
      expect(block, name).toContain('onMouseDown={keepEditorFocus}');
      expect(block, `${name} click 照开`).toMatch(/onClick=\{\(\) => \{ void pick\w+Interactive\(\); \}\}/);
    }
  });

  it('状态栏 Ln/Col 也吃同一颗主人（⛔ 两份 preventDefault）', () => {
    const cursor = bar.slice(bar.indexOf('export function StatusCursor'), bar.indexOf('export function StatusProblems'));
    expect(cursor).toContain('onMouseDown={keepEditorFocus}');
    expect(bar, '⛔ 再养一份内联 preventDefault').not.toContain('onMouseDown={(e) => { e.preventDefault(); }}');
  });
});
