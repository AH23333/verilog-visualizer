/**
 * R1007：写覆盖必须换新表——set/clear 原地改缓存对象时，KeybindingsView 的
 * `overrides` 引用不变，rows useMemo 跳过重算：改绑/恢复默认写进了 localStorage，
 * 屏上却还是旧键，用户以为没生效。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  readUserKeymap, setKeybindingOverride, clearKeybindingOverride, resetUserKeymapCacheForTest,
} from '../../src/app/userKeymap';

const makeStorage = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
  };
};
let saved: unknown;
beforeEach(() => {
  saved = (globalThis as Record<string, unknown>).localStorage;
  (globalThis as Record<string, unknown>).localStorage = makeStorage();
  resetUserKeymapCacheForTest();
});
afterEach(() => {
  if (saved === undefined) delete (globalThis as Record<string, unknown>).localStorage;
  else (globalThis as Record<string, unknown>).localStorage = saved;
  resetUserKeymapCacheForTest();
});

describe('R1007：覆盖表写路径返回新引用', () => {
  it('set 换新表，旧快照不被改写', () => {
    setKeybindingOverride('a.one', 'Mod+Q');
    const first = readUserKeymap();
    setKeybindingOverride('b.two', 'Mod+W');
    const second = readUserKeymap();
    expect(second).not.toBe(first);
    expect(first).toEqual({ 'a.one': 'Mod+Q' });
    expect(second).toEqual({ 'a.one': 'Mod+Q', 'b.two': 'Mod+W' });
  });

  it('clear 换新表，旧快照保留被摘条目的历史值', () => {
    setKeybindingOverride('a.one', 'Mod+Q');
    setKeybindingOverride('b.two', 'Mod+W');
    const before = readUserKeymap();
    expect(clearKeybindingOverride('a.one')).toBe('ok');
    const after = readUserKeymap();
    expect(after).not.toBe(before);
    expect(before).toEqual({ 'a.one': 'Mod+Q', 'b.two': 'Mod+W' });
    expect(after).toEqual({ 'b.two': 'Mod+W' });
  });
});
