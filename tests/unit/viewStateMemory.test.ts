/**
 * UI 拉齐批 B80 尺：viewState 持久记忆纯逻辑——
 *  ① 键名分档（per 工程根——同 rel 跨根 ⛔ 串档）＋读写往返＋缺席 null；
 *  ② LRU（重写同键＝触碰摘尾插〔不挤爆〕；超帽摘最旧——帽值钉）；
 *  ③ 坏档＝空账（⛔ 拿异常炸调用方）；
 *  ④ 接线钉（IdeShell：回放〔pendingLine 优先〕＋记账两路戳＋关格最后一存＋dispose 前序）。
 * localStorage 用 Map 背 stub（threadStore.test 先例——⛔ 依赖测试环境内建）。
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

import { VIEWSTATE_CAP, viewStateBookKey, readViewStateBook, readViewState, writeViewState } from '../../src/app/viewStateMemory';

const read = (p: string): string => readFileSync(join(__dirname, '..', '..', p), 'utf8');

beforeEach(() => store.clear());

describe('B80 ①：键名分档＋读写往返', () => {
  it('键含工程根（同 rel 跨根各是一本账）', () => {
    expect(viewStateBookKey('D:/a')).toBe('vvh.wb.viewState.D:/a');
    expect(viewStateBookKey('D:/a')).not.toBe(viewStateBookKey('D:/b'));
    writeViewState('D:/a', 'src/top.v', { cursor: 1 });
    expect(readViewState('D:/a', 'src/top.v')).toEqual({ cursor: 1 });
    expect(readViewState('D:/b', 'src/top.v'), '跨根读不到（⛔ 串档）').toBeNull();
  });
  it('缺席＝null；读整本＝账形（坏档＝空账）', () => {
    expect(readViewState('D:/a', 'none.v')).toBeNull();
    store.set(viewStateBookKey('D:/bad'), '{not json');
    expect(readViewStateBook('D:/bad'), '坏 JSON＝空账').toEqual({});
    store.set(viewStateBookKey('D:/arr'), '[1,2]');
    expect(readViewStateBook('D:/arr'), '数组档＝空账').toEqual({});
  });
});

describe('B80 ②：LRU（触碰＋超帽摘最旧）', () => {
  it('重写同键＝触碰（插尾）；超帽摘最旧——帽值钉 VIEWSTATE_CAP', () => {
    expect(VIEWSTATE_CAP).toBe(200);
    writeViewState('D:/a', 'x.v', 1);
    writeViewState('D:/a', 'y.v', 2);
    writeViewState('D:/a', 'x.v', 3);   // 触碰：x 提到尾
    expect(Object.keys(readViewStateBook('D:/a')), '触碰后 x 在尾').toEqual(['y.v', 'x.v']);
    for (let i = 0; i < VIEWSTATE_CAP; i++) writeViewState('D:/a', `f${String(i).padStart(3, '0')}.v`, i);
    writeViewState('D:/a', 'overflow.v', 'z');
    const keys = Object.keys(readViewStateBook('D:/a'));
    expect(keys.length, '超帽后仍是帽值').toBe(VIEWSTATE_CAP);
    expect(keys.includes('x.v') && keys.includes('y.v'), '最早两颗被摘').toBe(false);
    expect(keys[keys.length - 1], '最新一颗在尾').toBe('overflow.v');
  });
});

describe('B80 ④：接线钉（IdeShell）', () => {
  const shell = read('src/app/IdeShell.tsx');
  it('回放：pendingLine 优先（带 line 开格 ⛔ 拿旧记忆盖）＋restoreViewState 真调', () => {
    expect(shell).toContain('if (pendingLineRef.current === null) {');
    const seg = shell.slice(shell.indexOf('if (pendingLineRef.current === null) {'));
    expect(seg.slice(0, 400), '回放段读档').toContain('readViewState(vsRoot, path)');
    expect(seg.slice(0, 400), '回放段真调').toContain('ed.restoreViewState(');
  });
  it('记账：光标/滚动两路戳同一防抖＋防抖臂现读 editorRef（⛔ 快照）', () => {
    expect(shell).toContain('cursorSub = ed.onDidChangeCursorPosition(() => { notifyFocus(); bumpCursor(); scheduleViewStateSave(); });');
    expect(shell).toContain("scrollSub = ed.onDidScrollChange(() => { scheduleViewStateSave(); });");
    expect(shell).toContain('const edNow = editorRef.current;');
    expect(shell).toContain('const vs = edNow.saveViewState();');
    expect(shell).toContain('writeViewState(root, pathRef.current, vs);');
  });
  it('关格最后一存（dispose **前**——存完才销）＋两订阅＋计时器全摘', () => {
    const cleanup = shell.slice(shell.indexOf('return () => { live = false;'));
    expect(cleanup, 'scrollSub 摘').toContain('scrollSub?.dispose();');
    expect(cleanup, '防抖计时清').toContain('if (vsTimer) { clearTimeout(vsTimer); vsTimer = null; }');
    expect(cleanup, '最后一存').toContain('const vsF = rootF ? ed.saveViewState() : null;');
    expect(cleanup, '存完写账').toContain('if (rootF && vsF) writeViewState(rootF, pathRef.current, vsF);');
    expect(cleanup.indexOf('saveViewState'), '存在 dispose 前（顺序钉——销了就没得存）').toBeLessThan(cleanup.indexOf('ed?.dispose();'));
  });
  it('import 在案（⛔ 壳里再写档判据）', () => {
    expect(shell).toContain("import { readViewState, writeViewState } from './viewStateMemory';");
  });
});
