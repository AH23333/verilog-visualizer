/**
 * R4xx／批次B：QuickInput 服务层纯逻辑单测（无 DOM——测 store 队列 + 模糊过滤这两颗可脱离
 * React 验证的部分；渲染面 <QuickInputLayer> 的键鼠行为归真机／Playwright 那格）。
 */
import { describe, expect, it } from 'vitest';
import {
  showInput, showConfirm, showPick, getActiveRequest, finishRequest, subscribeQuickInput,
  fuzzyScore, fuzzyFilter, type QuickPickItem,
} from '../../src/app/quickInput/quickInputService';

describe('quickInput 模糊过滤', () => {
  it('空 query＝原样全返（保序）', () => {
    const items: QuickPickItem[] = [{ id: 'a', label: 'alpha' }, { id: 'b', label: 'beta' }];
    expect(fuzzyFilter(items, '')).toEqual(items);
    expect(fuzzyFilter(items, '   ')).toEqual(items);
  });

  it('子序列命中：按序匹配即中，乱序不中', () => {
    const items: QuickPickItem[] = [{ id: 'a', label: 'main.tsx' }, { id: 'b', label: 'app.ts' }];
    const hit = fuzzyFilter(items, 'mts');
    expect(hit.map((i) => i.id)).toContain('a');   // m-t-s 命中 main.tsx（m..ts）
    expect(hit.map((i) => i.id)).not.toContain('b');
  });

  it('大小写不敏感 + 连续/词首加权（越靠前分越高）', () => {
    expect(fuzzyScore('main.tsx', 'MAIN')).toBeGreaterThan(0);
    expect(fuzzyScore('readme', 'xyz')).toBe(-1);
    // 词首（分隔符后）命中比句中命中加分 → 同串下前者排名更前
    const items: QuickPickItem[] = [{ id: 'mid', label: 'aXbX' }, { id: 'head', label: 'Xab' }];
    const sorted = fuzzyFilter(items, 'X');
    expect(sorted[0].id).toBe('head');   // X 在词首
  });
});

describe('quickInput 服务层 store（模块级单例队列）', () => {
  it('showInput：队首即活跃请求，finish 字符串 → Promise 收到该值', async () => {
    const p = showInput({ title: '重命名' });
    const req = getActiveRequest();
    expect(req?.kind).toBe('input');
    finishRequest(req!, 'hello');
    await expect(p).resolves.toBe('hello');
    expect(getActiveRequest()).toBeNull();   // 结算后队列空
  });

  it('取消（undefined）：input/pick 回 undefined、confirm 回 false', async () => {
    const pIn = showInput({ title: 'x' });
    finishRequest(getActiveRequest()!, undefined);
    await expect(pIn).resolves.toBeUndefined();

    const pOk = showConfirm({ title: 'x', message: 'y' });
    finishRequest(getActiveRequest()!, false);
    await expect(pOk).resolves.toBe(false);
  });

  it('FIFO：先入队者先当队首；结算队首后露出下一颗', async () => {
    const pA = showInput({ title: 'A' });
    const pB = showInput({ title: 'B' });
    expect(getActiveRequest()?.kind).toBe('input');
    // 队首＝A：finish 掉它，B 才上位
    finishRequest(getActiveRequest()!, 'a');
    await expect(pA).resolves.toBe('a');
    finishRequest(getActiveRequest()!, 'b');
    await expect(pB).resolves.toBe('b');
    expect(getActiveRequest()).toBeNull();
  });

  it('showPick：finish 命中项回该项，finish undefined 回 undefined', async () => {
    const items: QuickPickItem[] = [{ id: '1', label: 'one' }, { id: '2', label: 'two' }];
    const p = showPick({ items });
    finishRequest(getActiveRequest()!, items[1]);
    await expect(p).resolves.toBe(items[1]);

    const p2 = showPick({ items });
    finishRequest(getActiveRequest()!, undefined);
    await expect(p2).resolves.toBeUndefined();
  });

  it('showConfirm.update：原地换文案（两段式删除「数不清→真话」），已结算＝no-op ⛔ 复活', async () => {
    const h = showConfirm({ title: '永久删除 a/？', message: '数不清里面有几项' });
    h.update({ message: '会连里面的 3 项一起删掉' });
    const req = getActiveRequest();
    expect(req?.kind).toBe('confirm');
    if (req?.kind === 'confirm') expect(req.o.message).toBe('会连里面的 3 项一起删掉');
    finishRequest(req!, true);
    await expect(h).resolves.toBe(true);
    // 结算后再 update＝no-op（⛔ 把已关的框弹回来）
    h.update({ message: '不该再出现' });
    expect(getActiveRequest()).toBeNull();
  });

  it('subscribe：入队与结算各通知一次（快照变即回调）', () => {
    let calls = 0;
    const off = subscribeQuickInput(() => { calls++; });
    const p = showInput({ title: 'z' });
    expect(calls).toBe(1);            // 入队通知
    finishRequest(getActiveRequest()!, 'z');
    expect(calls).toBe(2);            // 结算通知
    off();
    const p2 = showInput({ title: 'z2' });
    expect(calls).toBe(2);            // 退订后不再收
    finishRequest(getActiveRequest()!, undefined);
    void p; void p2;
  });
});
