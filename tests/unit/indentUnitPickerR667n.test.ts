/**
 * R667n（c36）：状态栏缩进钮——单位（空格/制表符）与宽度同一张清单。
 *  ① 旧形只开「2/4/8 个空格」；Tab 档把制表宽度谎报成空格数，且状态栏点不到单位切换。
 *  ② 修形：清单前列「使用空格缩进／使用制表符缩进」，宽度按当前单位念「n 个空格」或「n 列宽（制表符）」。
 * 尺法：headless picker 的 items/activeId＋选中后的 set 臂；桌面幕验见 c36-progress.md。
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pickTabSizeInteractive, readInsertSpacesPref } from '../../src/app/editorPrefs';
import { getActiveRequest, finishRequest } from '../../src/app/quickInput/quickInputService';
import {
  registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel,
} from '../../src/app/workbenchFocus';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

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
beforeEach(() => { saved = (globalThis as { localStorage?: unknown }).localStorage; (globalThis as { localStorage?: unknown }).localStorage = makeStorage(); });
afterEach(() => { (globalThis as { localStorage?: unknown }).localStorage = saved; });

describe('R667n ①：单位两档入列，Tab 档宽度不说「个空格」', () => {
  it('清单含使用空格/制表符；当前 Tab 档的宽度项念列宽', async () => {
    registerSourceEditor('src:l36', {
      path: () => 'tabs.v', selection: () => null,
      tabSize: () => 4, insertSpaces: () => false, setTabSize: vi.fn(), setInsertSpaces: vi.fn(),
    });
    setActiveSourcePanel('src:l36');
    const p = pickTabSizeInteractive();
    const req = getActiveRequest();
    expect(req?.kind).toBe('pick');
    if (req && req.kind === 'pick') {
      const ids = req.o.items.map((it) => it.id);
      expect(ids.slice(0, 2)).toEqual(['spaces', 'tabs']);
      expect(req.o.items.find((it) => it.id === 'tabs')?.description).toBeTruthy();
      const width4 = req.o.items.find((it) => it.id === '4');
      expect(width4?.label).toContain('列宽（制表符）');
      expect(width4?.label).not.toContain('个空格');
      expect(req.o.activeId).toBe('4');
    }
    if (req) finishRequest(req, undefined);
    await p;
    unregisterSourceEditor('src:l36');
  });
});

describe('R667n ②：选中单位＝切＋记全局缺省（可来回）', () => {
  it('空格→制表符→空格：set 臂与缺省同步，选回当前＝no-op', async () => {
    let spaces = true;
    const calls: boolean[] = [];
    registerSourceEditor('src:l37', {
      path: () => 'unit.v', selection: () => null,
      tabSize: () => 4,
      insertSpaces: () => spaces,
      setInsertSpaces: (on) => { spaces = on; calls.push(on); },
      setTabSize: vi.fn(),
    });
    setActiveSourcePanel('src:l37');

    const p1 = pickTabSizeInteractive();
    const r1 = getActiveRequest();
    if (r1) finishRequest(r1, { id: 'tabs', label: '使用制表符缩进' });
    await p1;
    expect(calls).toEqual([false]);
    expect(spaces).toBe(false);
    expect(readInsertSpacesPref()).toBe(false);

    const p2 = pickTabSizeInteractive();
    const r2 = getActiveRequest();
    if (r2) finishRequest(r2, { id: 'tabs', label: '使用制表符缩进' });   // 选回当前＝no-op
    await p2;
    expect(calls).toEqual([false]);
    expect(spaces).toBe(false);

    const p3 = pickTabSizeInteractive();
    const r3 = getActiveRequest();
    if (r3) finishRequest(r3, { id: 'spaces', label: '使用空格缩进' });
    await p3;
    expect(calls).toEqual([false, true]);
    expect(spaces).toBe(true);
    expect(readInsertSpacesPref()).toBe(true);
    unregisterSourceEditor('src:l37');
  });
});

describe('R667n ③：源码钉——状态栏改用同一颗缩进快选', () => {
  it('StatusTabSize 仍调 pickTabSizeInteractive；文案改「选择缩进」', () => {
    const bar = read('src/app/StatusBar.tsx');
    const block = bar.slice(bar.indexOf('export function StatusTabSize'), bar.indexOf('export function StatusEol'));
    expect(block).toContain('onClick={() => { void pickTabSizeInteractive(); }}');
    expect(block).toContain("title={t('选择缩进')}");
  });
});
