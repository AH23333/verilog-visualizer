/**
 * UI 拉齐批 B66 闸：Peek 浮层——
 *  ① 上下文三行算子（refsWithContext——peek 与 B65 改名清单共用〔⛔ 两处各切 lines〕）＋名字列定位；
 *  ② 锚点算子（行下沿＋左/右夹界）；
 *  ③ 会话台账（开仓选中归零／夹界不环绕／关窗复位——⛔ React state 第二颗真源）；
 *  ④ 跳走缝（ideBus CustomEvent——line+column 全带；跳前关窗）；
 *  ⑤ 接线源码钉（键位接管两处＋浮层挂载＋ideOpen column 分流＋pane 定位＋en 键）。
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { refsWithContext, firstRefColumnInLine } from '../../src/app/gotoDefinition';
import {
  openPeek, getPeek, subscribePeek, selectPeek, selectPeekDelta, closePeek,
  jumpSelectedPeek, computePeekAnchor, type PeekResult,
} from '../../src/app/peekView';
import { onIdeOpen, type IdeOpenDetail } from '../../src/app/ideBus';

describe('B66 ①：上下文三行＋名字列定位', () => {
  it('refsWithContext：首行无 before／尾行无 after＝空串；行列 1 基照实', () => {
    const hits = refsWithContext('module foo (\n);\nfoo u0 (\n);', 'foo');
    expect(hits).toHaveLength(2);
    expect(hits[0]).toEqual({ line: 1, column: 8, before: '', text: 'module foo (', after: ');' });
    expect(hits[1]).toEqual({ line: 3, column: 1, before: ');', text: 'foo u0 (', after: ');' });
    expect(refsWithContext('nothing here', 'foo')).toEqual([]);
  });
  it('firstRefColumnInLine：词界首命中列；无命中 null；右界粘连不中', () => {
    expect(firstRefColumnInLine('module foo (', 'foo')).toBe(8);
    expect(firstRefColumnInLine('wire foo2;', 'foo')).toBeNull();
    expect(firstRefColumnInLine('no hit', 'foo')).toBeNull();
  });
});

describe('B66 ②：锚点算子', () => {
  const host = { offsetTop: 30, offsetLeft: 10, parentElement: { clientWidth: 900 } };
  it('行下沿＋2px；host 偏移照加', () => {
    expect(computePeekAnchor({ top: 100, left: 50, height: 19 }, host)).toEqual({ top: 30 + 100 + 19 + 2, left: 60 });
  });
  it('夹界：负左夹 8；过右夹 pane 宽 −588；sp 缺席＝回落档', () => {
    expect(computePeekAnchor({ top: 0, left: -500, height: 19 }, host).left).toBe(8);
    expect(computePeekAnchor({ top: 0, left: 5000, height: 19 }, host).left).toBe(900 - 588);
    expect(computePeekAnchor(null, host)).toEqual({ top: 70, left: 30 });
    expect(computePeekAnchor(null, null)).toEqual({ top: 40, left: 20 });   // 双缺席＝回落档原样
  });
});

describe('B66 ③：会话台账', () => {
  const rows: PeekResult[] = [
    { path: 'a.v', line: 1, column: 8, before: '', text: 'module foo (', after: '' },
    { path: 'b.v', line: 4, column: 1, before: '', text: 'foo u0 (', after: '' },
    { path: 'c.v', line: 9, column: 5, before: '', text: 'x foo y', after: '' },
  ];
  it('开仓＝选中归零＋订阅放枪；夹界不环绕（到头照实停）', () => {
    let ticks = 0;
    const off = subscribePeek(() => { ticks += 1; });
    openPeek('references', 'foo', rows, 'src:a.v', { top: 10, left: 20 });
    expect(getPeek().selected).toBe(0);
    expect(ticks).toBeGreaterThan(0);
    selectPeekDelta(99);
    expect(getPeek().selected).toBe(2);
    selectPeekDelta(1);            // 顶到头＝不动（⛔ 环绕回开头）
    expect(getPeek().selected).toBe(2);
    selectPeek(-99);
    expect(getPeek().selected).toBe(0);
    off();
    closePeek();
  });
  it('关窗复位＋原格认领（originId 跟开仓格）', () => {
    openPeek('definition', 'foo', rows, 'src:b.v', { top: 1, left: 2 });
    expect(getPeek().originId).toBe('src:b.v');
    closePeek();
    expect(getPeek().phase).toBe('closed');
  });
});

describe('B66 ④：跳走缝（ideBus——line+column 全带；跳前关窗）', () => {
  beforeAll(() => {
    // node 无 window：最小总线桩（ideBus 的 window.dispatchEvent/addEventListener 两面）。
    const handlers = new Set<(e: Event) => void>();
    (globalThis as Record<string, unknown>).window = {
      addEventListener: (_: string, fn: (e: Event) => void) => handlers.add(fn),
      removeEventListener: (_: string, fn: (e: Event) => void) => handlers.delete(fn),
      dispatchEvent: (ev: Event) => { for (const fn of [...handlers]) fn(ev); return true; },
    };
  });
  it('jumpSelectedPeek＝requestIdeOpen(src, path, line, column)＋关窗', () => {
    const got: IdeOpenDetail[] = [];
    const off = onIdeOpen((d) => got.push(d));
    openPeek('definition', 'foo', [
      { path: 'rtl/top.v', line: 12, column: 8, before: '', text: 'module foo (', after: '' },
      { path: 'rtl/sub.v', line: 3, column: 1, before: '', text: 'foo u0 (', after: '' },
    ], 'src:rtl/top.v', { top: 0, left: 0 });
    selectPeek(1);
    jumpSelectedPeek();
    expect(got).toEqual([{ kind: 'src', path: 'rtl/sub.v', line: 3, column: 1 }]);
    expect(getPeek().phase).toBe('closed');
    off();
  });
});

describe('B66 ⑤：接线源码钉', () => {
  it('键位接管两处（F12／Shift+F12 addCommand 覆盖本格默认绑定）＋provider 照旧在册', () => {
    const sh = readFile('src/app/IdeShell.tsx');
    expect(sh).toContain("ed.addCommand(monaco.KeyCode.F12, () => { void openPeekAtCursor('definition', props.api.id, edCreated, host, pathRef.current); });");
    expect(sh).toContain("ed.addCommand(monaco.KeyMod.Shift | monaco.KeyCode.F12, () => { void openPeekAtCursor('references', props.api.id, edCreated, host, pathRef.current); });");
    expect(sh).toContain("monaco.languages.registerDefinitionProvider('verilog', definitionProvider);");
    expect(sh).toContain("monaco.languages.registerReferenceProvider('verilog', referenceProvider);");
  });
  it('浮层挂载（pane 内按 originId 认领）＋ideOpen column 分流＋pane 相对定位', () => {
    const sh = readFile('src/app/IdeShell.tsx');
    expect(sh).toContain('<PeekOverlay panelId={props.api.id} />');
    expect(sh).toContain('if (d.column !== undefined) jumpToHit(d.path, d.line ?? 1, d.column);');
    const css = readFile('src/app/ide.css');
    expect(css).toContain('.vv-source-pane { height: 100%; min-height: 0; display: flex; flex-direction: column; background: var(--ide-editor); position: relative; }');
  });
  it('脸＝真订阅模块台账（⛔ React state 第二颗）＋键盘 capture 相', () => {
    const ov = readFile('src/app/PeekOverlay.tsx');
    expect(ov).toContain('useSyncExternalStore(subscribePeek, getPeek)');
    expect(ov).toContain("window.addEventListener('keydown', onKey, true)");
    expect(ov).toContain('jumpSelectedPeek()');
  });
  it('en 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ['没有「{word}」的定义。', '没有「{word}」的引用。', '定义：{word}', '引用：{word}', '{n} 处', '↑↓ 选择 · Enter 跳转 · Esc 关闭']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
