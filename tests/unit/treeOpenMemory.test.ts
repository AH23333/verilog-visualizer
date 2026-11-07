/**
 * UI 拉齐批 B81 尺：树展开状态持久记忆——
 *  ① 键名双段分档（root::section——三节各一本）＋读写往返＋坏档空账；
 *  ② 折叠全部清档（按根前缀摘所有节——他根/他族键 ⛔ 误伤）；
 *  ③ UnifiedTree 接线钉（onToggle 记账读 openState 全账＋initialOpenState 铺档＋回放补拉
 *    fetchDir〔幂等〕＋帽 300）；
 *  ④ IdeShell 折叠全部清档接线钉（allOpen 支才清——「展开全部」 ⛔ 清记忆）。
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

import { treeOpenBookKey, readTreeOpenBook, writeTreeOpenBook, clearTreeOpenBooks } from '../../src/app/treeOpenMemory';

const read = (p: string): string => readFileSync(join(__dirname, '..', '..', p), 'utf8');

beforeEach(() => store.clear());

describe('B81 ①：键名双段＋读写往返', () => {
  it('键含 root::section（三节各一本＋跨根各是一本账）', () => {
    expect(treeOpenBookKey('D:/a', 'u')).toBe('vvh.wb.treeOpen.D:/a::u');
    expect(treeOpenBookKey('D:/a', 'u')).not.toBe(treeOpenBookKey('D:/a', 'src'));
    expect(treeOpenBookKey('D:/a', 'u')).not.toBe(treeOpenBookKey('D:/b', 'u'));
    writeTreeOpenBook('D:/a', 'u', { 'dir:u:src': true });
    expect(readTreeOpenBook('D:/a', 'u')).toEqual({ 'dir:u:src': true });
    expect(readTreeOpenBook('D:/a', 'src'), '跨节读不到').toEqual({});
    expect(readTreeOpenBook('D:/b', 'u'), '跨根读不到').toEqual({});
  });
  it('坏档＝空账（⛔ 拿异常炸渲染）', () => {
    store.set(treeOpenBookKey('D:/a', 'u'), '{oops');
    expect(readTreeOpenBook('D:/a', 'u')).toEqual({});
    store.set(treeOpenBookKey('D:/a', 'doc'), '["x"]');
    expect(readTreeOpenBook('D:/a', 'doc'), '数组档＝空账').toEqual({});
  });
});

describe('B81 ②：折叠全部清档（按根前缀——他根/他族 ⛔ 误伤）', () => {
  it('清三根节档；他根档与 viewState 族键原样', () => {
    writeTreeOpenBook('D:/a', 'u', { 'dir:u:x': true });
    writeTreeOpenBook('D:/a', 'src', { 'dir:u:y': true });
    writeTreeOpenBook('D:/b', 'u', { 'dir:u:z': true });
    store.set('vvh.wb.viewState.D:/a', '{"src/top.v":{}}');
    clearTreeOpenBooks('D:/a');
    expect(readTreeOpenBook('D:/a', 'u'), '本节档清').toEqual({});
    expect(readTreeOpenBook('D:/a', 'src'), '另节同根清').toEqual({});
    expect(readTreeOpenBook('D:/b', 'u'), '他根 ⛔ 误伤').toEqual({ 'dir:u:z': true });
    expect(store.get('vvh.wb.viewState.D:/a'), '他族键 ⛔ 误伤').toBe('{"src/top.v":{}}');
  });
});

describe('B81 ③：UnifiedTree 接线钉', () => {
  const ut = read('src/app/UnifiedTree.tsx');
  it('onToggle 记账：读 openState 全账（reveal 自动展开随账入座）＋只留真开的 dir 行＋防抖', () => {
    expect(ut, 'openState 全账现读').toContain('api.openState ?? {}');
    expect(ut, '只留 dir:u: 族真开行').toContain("if (on && id.startsWith('dir:u:')) out[id] = true;");
    expect(ut, '写账（secId 缺省『u』——optional prop ⛔ 直喂）').toContain('writeTreeOpenBook(projectRoot, secId, out);');
    expect(ut, 'onToggle 戳记账').toContain('scheduleOpenSave();');
  });
  it('回放：initialOpenState 铺档＋补拉 fetchDir（幂等——⛔ 拉完再 dispatch open）＋帽 300', () => {
    expect(ut, '铺档读记忆').toContain('readTreeOpenBook(projectRoot, secId)');
    expect(ut, 'Tree 收 initialOpenState').toContain('initialOpenState={initialOpenState}');
    expect(ut, '回放补拉').toContain('for (const id of ids) fetchDir(relOfUnifiedDir(id));');
    expect(ut, '回放帽 300').toContain('.slice(0, 300)');
    const replay = ut.slice(ut.indexOf('const initialOpenState = useMemo'), ut.indexOf('const initialOpenState = useMemo') + 1400);
    expect(replay, 'remount 重读档（折叠全部清档后＝全收）').toContain('[projectRoot, secId, treeEpoch]');
  });
  it('import 在案（⛔ 组件里再写档判据）', () => {
    expect(ut).toContain("import { readTreeOpenBook, writeTreeOpenBook } from './treeOpenMemory';");
  });
});

describe('B81 ④：IdeShell 折叠全部清档接线钉', () => {
  const shell = read('src/app/IdeShell.tsx');
  it('全收支才清（「展开全部」 ⛔ 清记忆）＋import 在案', () => {
    expect(shell).toContain("import { clearTreeOpenBooks } from './treeOpenMemory';");
    expect(shell, '全收支清档').toContain('if (allOpen && status?.projectRoot) clearTreeOpenBooks(status.projectRoot);');
    const seg = shell.slice(shell.indexOf('if (allOpen && status?.projectRoot) clearTreeOpenBooks'), shell.indexOf('if (allOpen && status?.projectRoot) clearTreeOpenBooks') + 300);
    expect(seg, '清档先于 remount（remount 重读空档＝全收）').toContain('setTreeEpoch((e) => e + 1);');
  });
});
