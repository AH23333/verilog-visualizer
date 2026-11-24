/**
 * UI 拉齐批 B82 尺：工作台开合态记忆——
 *  ① 档键/整形（只认真布尔＋真节键；坏档/数组/脏型＝空账——⛔ 拿脏档炸 boot）；
 *  ② 写读往返＋整覆写；
 *  ③ 接线钉（三颗 useState 读档铺初值＋同拍写档 effect＋import）。
 * localStorage 用 Map 背 stub（threadStore.test 先例）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// localStorage stub（Map 背，随案重置）
const store = new Map<string, string>();
const localStorageStub = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => { store.set(k, String(v)); },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => store.clear(),
  get length() { return store.size; },
  key: (i: number) => [...store.keys()][i] ?? null,
};
(globalThis as { localStorage?: Storage }).localStorage = localStorageStub as Storage;

import { CHROME_MEMORY_KEY, readChromeMemory, writeChromeMemory } from '../../src/app/chromeMemory';

const read = (p: string): string => readFileSync(join(__dirname, '..', '..', p), 'utf8');

beforeEach(() => store.clear());

describe('B82 ①：档键＋整形', () => {
  it('键在案；真布尔＋真节键才入账（脏型/多键 ⛔ 漏进来）', () => {
    expect(CHROME_MEMORY_KEY).toBe('vvh.wb.chrome');
    store.set(CHROME_MEMORY_KEY, JSON.stringify({
      sideOpen: false, panelOpen: 'yes', secOpen: { u: false, src: 1, doc: true, ol: null, bogus: true }, extra: 1,
    }));
    expect(readChromeMemory()).toEqual({ sideOpen: false, secOpen: { u: false, doc: true } });
  });
  it('坏档/数组档/缺席＝空账', () => {
    expect(readChromeMemory()).toEqual({});
    store.set(CHROME_MEMORY_KEY, '{bad');
    expect(readChromeMemory(), '坏 JSON').toEqual({});
    store.set(CHROME_MEMORY_KEY, '[1]');
    expect(readChromeMemory(), '数组档').toEqual({});
  });
});

describe('B82 ②：写读往返（整覆写）', () => {
  it('缺键保持未决；显式开/关各读各的', () => {
    expect(readChromeMemory().panelOpen).toBeUndefined();
    for (const panelOpen of [true, false]) {
      writeChromeMemory({ panelOpen });
      expect(readChromeMemory().panelOpen).toBe(panelOpen);
    }
  });
  it('三族一本账写回再读全对', () => {
    writeChromeMemory({ sideOpen: false, panelOpen: true, secOpen: { u: true, src: false, doc: true, ol: false } });
    expect(JSON.parse(store.get(CHROME_MEMORY_KEY)!)).toEqual({ sideOpen: false, panelOpen: true, secOpen: { u: true, src: false, doc: true, ol: false } });
    expect(readChromeMemory()).toEqual({ sideOpen: false, panelOpen: true, secOpen: { u: true, src: false, doc: true, ol: false } });
  });
});

describe('B82 ③：接线钉（IdeShell）', () => {
  const shell = read('src/app/IdeShell.tsx');
  it('三颗 state 读档铺初值（缺键＝真缺省——用户收掉的重开别再弹出来）', () => {
    expect(shell, 'sideOpen 读档').toContain('useState(() => readChromeMemory().sideOpen ?? true)');
    expect(shell, 'panelOpen 读档').toContain('useState(() => readChromeMemory().panelOpen ?? false)');
    expect(shell, 'secOpen 读档').toContain('const s = readChromeMemory().secOpen;');
    expect(shell, 'secOpen 缺键全真缺省').toContain("{ u: s?.u ?? true, src: s?.src ?? true, doc: s?.doc ?? true, ol: s?.ol ?? true }");
  });
  it('同拍写档 effect（一颗键一趟 IPC——⛔ 各 setter 处手写）＋import 在案', () => {
    expect(shell).toContain('useEffect(() => { writeChromeMemory({ sideOpen, panelOpen, secOpen }); }, [sideOpen, panelOpen, secOpen]);');
    expect(shell).toContain("import { readChromeMemory, writeChromeMemory } from './chromeMemory';");
  });
});
