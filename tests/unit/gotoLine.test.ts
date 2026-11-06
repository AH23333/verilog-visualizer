/**
 * UI 拉齐批 B1 闸：转到行（Ctrl+G／状态栏 Ln/Col 点击）——
 *  ① parseGotoLine 纯函数（行[:列]／正整数闸／范围闸）；
 *  ② workbenchFocus 台账三臂（cursor/lineCount/revealLine 现读、粘性、关格即清）＋订阅派发；
 *  ③ gotoLineInteractive 流程（quickInput 单例 headless 驱动：getActiveRequest/finishRequest
 *    模拟输入与 Esc；无源码格＝诚实拒不发请求）。
 * ⚠ 模块态顺序依赖：「无焦点」用例必须在任何 setActiveSourcePanel 之前跑（台账 activeId '' 起步）；
 *   每个交互用例收尾 unregister 自清（⛔ 留脏账给别家）。
 */
import { describe, it, expect } from 'vitest';
import { parseGotoLine, gotoLineInteractive } from '../../src/app/gotoLine';
import {
  registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel,
  currentFocusCursor, focusLineCount, revealInFocus, subscribeFocus,
} from '../../src/app/workbenchFocus';
import { getActiveRequest, finishRequest } from '../../src/app/quickInput/quickInputService';

describe('UI 拉齐批 B1：转到行（Ctrl+G／状态栏 Ln/Col）', () => {
  // ── ① parseGotoLine 纯函数 ──
  it('解析：行／行:列／空白容错', () => {
    expect(parseGotoLine('5', 0)).toEqual({ line: 5 });
    expect(parseGotoLine('5:3', 0)).toEqual({ line: 5, column: 3 });
    expect(parseGotoLine(' 12 : 7 ', 0)).toEqual({ line: 12, column: 7 });
  });
  it('拒：0／负／非数／列 0／多余冒号／空串', () => {
    for (const bad of ['0', '-1', 'abc', '5:0', '1:2:3', '5x', '']) {
      expect(parseGotoLine(bad, 0), `「${bad}」应 shape 拒`).toEqual({ error: 'shape' });
    }
  });
  it('范围：maxLine>0 超界 range；maxLine=0 不卡上限', () => {
    expect(parseGotoLine('101', 100)).toEqual({ error: 'range' });
    expect(parseGotoLine('100', 100)).toEqual({ line: 100 });
    expect(parseGotoLine('999999', 0)).toEqual({ line: 999999 });
  });

  // ── ② 台账三臂（顺序：本用例必须先于一切 setActiveSourcePanel）──
  it('无源码格＝三臂照实缺席（⛔ 编读数／⛔ 无声失败）', () => {
    expect(currentFocusCursor()).toBeNull();
    expect(focusLineCount()).toBeNull();
    expect(revealInFocus(1)).toBe(false);
  });

  it('台账：cursor/lineCount 现读、revealLine 真跳、非 src 粘性、关格即清', () => {
    const jumped: Array<[number, number | undefined]> = [];
    registerSourceEditor('src:t1', {
      path: () => 'a.v', selection: () => null,
      cursor: () => ({ line: 7, column: 2 }), lineCount: () => 99,
      revealLine: (l, c) => { jumped.push([l, c]); },
    });
    setActiveSourcePanel('src:t1');
    expect(currentFocusCursor()).toEqual({ line: 7, column: 2 });
    expect(focusLineCount()).toBe(99);
    expect(revealInFocus(3, 9)).toBe(true);
    expect(jumped).toEqual([[3, 9]]);
    // 非 src 格抢焦点＝粘性保留（VS Code 状态栏同款——焦点进 AI 面板照念最后那颗编辑器）
    setActiveSourcePanel('ai');
    expect(currentFocusCursor()).toEqual({ line: 7, column: 2 });
    // 关格＝读数当场撤（⛔ 留在栏上装还活着）
    unregisterSourceEditor('src:t1');
    expect(currentFocusCursor()).toBeNull();
    expect(revealInFocus(1)).toBe(false);
  });

  it('订阅派发：关格注销时 notify 一拍（状态栏撤读数的链路）', () => {
    let ticks = 0;
    const off = subscribeFocus(() => { ticks += 1; });
    registerSourceEditor('src:t2', { path: () => 'b.v', selection: () => null });
    setActiveSourcePanel('src:t2');
    unregisterSourceEditor('src:t2');
    expect(ticks).toBe(1);
    off();
  });

  // ── ③ 交互流程（quickInput 单例 headless 驱动）──
  it('gotoLineInteractive：无源码格＝诚实拒（不发输入请求）', async () => {
    await gotoLineInteractive();
    expect(getActiveRequest()).toBeNull();
  });

  it('gotoLineInteractive：输入 3:9 → revealInFocus 真跳', async () => {
    const jumped: Array<[number, number | undefined]> = [];
    registerSourceEditor('src:t3', {
      path: () => 'c.v', selection: () => null,
      cursor: () => ({ line: 1, column: 1 }), lineCount: () => 100,
      revealLine: (l, c) => { jumped.push([l, c]); },
    });
    setActiveSourcePanel('src:t3');
    const p = gotoLineInteractive();
    const req = getActiveRequest();
    expect(req?.kind).toBe('input');
    if (req) finishRequest(req, '3:9');
    await p;
    expect(jumped).toEqual([[3, 9]]);
    unregisterSourceEditor('src:t3');
  });

  it('gotoLineInteractive：validate 红字拦超界与异形（合法放行）', async () => {
    registerSourceEditor('src:t4', {
      path: () => 'd.v', selection: () => null,
      cursor: () => ({ line: 1, column: 1 }), lineCount: () => 10,
      revealLine: () => undefined,
    });
    setActiveSourcePanel('src:t4');
    const p = gotoLineInteractive();
    const req = getActiveRequest();
    expect(req?.kind).toBe('input');
    if (req && req.kind === 'input') {
      const validate = req.o.validate;
      expect(validate, '转到行输入框必须带 validate（⛔ 超界/异形放行）').toBeTypeOf('function');
      expect(validate?.('11')).toContain('10');          // 超界＝范围红字（点名本文件行数）
      expect(validate?.('abc')).toBeTruthy();            // 异形＝形状红字
      expect(validate?.('5')).toBeNull();                // 合法＝放行
    }
    if (req) finishRequest(req, undefined);           // Esc 收尾（⛔ 留请求给别家用例）
    await p;
    unregisterSourceEditor('src:t4');
  });

  it('gotoLineInteractive：Esc 取消＝不跳（⛔ 把取消当确定）', async () => {
    const jumped: Array<[number, number | undefined]> = [];
    registerSourceEditor('src:t5', {
      path: () => 'e.v', selection: () => null,
      cursor: () => ({ line: 1, column: 1 }), lineCount: () => 50,
      revealLine: (l, c) => { jumped.push([l, c]); },
    });
    setActiveSourcePanel('src:t5');
    const p = gotoLineInteractive();
    const req = getActiveRequest();
    if (req) finishRequest(req, undefined);
    await p;
    expect(jumped).toEqual([]);
    unregisterSourceEditor('src:t5');
  });
});
