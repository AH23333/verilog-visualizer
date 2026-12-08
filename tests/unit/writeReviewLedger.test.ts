/**
 * R585（A 方案·用户拍板）尺：**门面写的逐块审阅面认领账**（`src/app/writeReviewLedger.ts`）。
 *
 * 病根（R581 量到的那颗 P1，R585 真窗复实锤）：模型走 MCP 门面写（fs.writeTextFile）时
 * sidecar 把它翻成 `shell` 事件（stdout＝回包那颗裸 result），而 AIPanel 的 `hasDiff` 只认
 * `file_edit` 的 old/content ⇒ 恒假 ⇒ 面板只剩一张「已完成」；写前 diff 只在
 * `needs_approval && !approval_bypassed` 那一格算 ⇒ 完全访问／自动放行那一路根本没算。
 * 真窗读数＝工具卡 1 张、`[data-vv-diff-review]` 0 张、hunk 0。
 *
 * 钉的六面：
 *  ① 形状守卫——只认「带旧文、旧≠新、没超帽」那一态（⛔ 空 diff 卡冒充看过）
 *  ② 认领＝FIFO＋幂等（同一颗档连写两次⛔ 串台；同一张卡反复渲染⛔ 抢走别人那一份）
 *  ③ 配对真源＝卡面 stdout 的落点串（绝对 `uri` 与根相对 `path` 两形都吃；非 JSON⛔ 猜一颗）
 *  ④ 装载臂只吃 `vvh:'push'` ＋ `op:'writeReview'`（别颗 op⛔ 入账）
 *  ⑤ TTL 与账帽（滞留的旧审阅面⛔ 无限期能被认领）
 *  ⑥ 接线在册（源钉）：卡片走 `diffReview` 槽＝**两张脸一张卡**、boot 装载在册、账侧⛔ 碰 DOM
 * @vitest-environment node
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  installWriteReviewLedger,
  pushWriteReview,
  reviewOfEvent,
  reviewKeysOfStdout,
  claimWriteReview,
  facadeReview,
  subscribeWriteReview,
  writeReviewVersion,
  resetWriteReviewLedger,
  WRITE_REVIEW_CAP,
  WRITE_REVIEW_TTL_MS,
  WRITE_REVIEW_SIZE_CAP,
  type WriteReview,
} from '../../src/app/writeReviewLedger';

const ROOT = 'D:/proj';
/** 时间基准：入账时刻一律贴着「现在」——认领臂按 TTL 判新旧，喂 epoch 秒＝探针自伤（R583 台架口径同族）。 */
const T0 = Date.now();

function reviewOf(over: Partial<WriteReview> = {}): WriteReview & { created?: boolean } {
  return {
    traceId: 'tr-1',
    tool: 'fs.writeTextFile',
    rel: 'top.v',
    uri: `${ROOT}/top.v`,
    old: 'module top;\nendmodule\n',
    new: 'module top(input clk);\nendmodule\n',
    ...over,
  };
}

class FakeWindow extends EventTarget {}

describe('R585 ① 形状守卫：只收「确实带旧文且旧≠新」那一态', () => {
  it('正常态＝六键齐形才入账', () => {
    expect(reviewOfEvent(reviewOf())).toMatchObject({ rel: 'top.v', uri: `${ROOT}/top.v` });
  });
  it('新建档（old 空）⛔ 入账——面板与 file_edit 同口径不出卡', () => {
    expect(reviewOfEvent(reviewOf({ old: '' }))).toBeNull();
    expect(pushWriteReview(reviewOf({ old: '' }))).toBe(false);
  });
  it('旧==新（原地重写一遍）⛔ 入账', () => {
    expect(reviewOfEvent(reviewOf({ new: 'module top;\nendmodule\n' }))).toBeNull();
  });
  it('单侧恰好 200KiB＝收；任一侧超帽＝⛔ 入账（按 UTF-8 字节，不按 JS 字符数）', () => {
    expect(reviewOfEvent(reviewOf({ new: 'x'.repeat(WRITE_REVIEW_SIZE_CAP) }))).not.toBeNull();
    expect(reviewOfEvent(reviewOf({ old: 'x'.repeat(WRITE_REVIEW_SIZE_CAP) }))).not.toBeNull();
    expect(reviewOfEvent(reviewOf({ new: 'x'.repeat(WRITE_REVIEW_SIZE_CAP + 1) }))).toBeNull();
    expect(reviewOfEvent(reviewOf({ old: 'x'.repeat(WRITE_REVIEW_SIZE_CAP + 1) }))).toBeNull();
    const exact = '汉'.repeat(WRITE_REVIEW_SIZE_CAP / 3);
    expect(reviewOfEvent(reviewOf({ new: exact }))).not.toBeNull();
    expect(reviewOfEvent(reviewOf({ new: exact + '汉' }))).toBeNull();
  });
  it('缺键／错型／裸 null ⛔ 入账（认不出形状＝没有，⛔ 假 diff）', () => {
    for (const bad of [undefined, null, 42, 'str', {}, { ...reviewOf(), old: 7 }, { ...reviewOf(), uri: null }]) {
      expect(reviewOfEvent(bad), `坏形：${JSON.stringify(bad)}`).toBeNull();
    }
  });
  it('同一 traceId 重投⛔ 叠两份（双窗/桥侧重发＝同一颗事实现两次手）', () => {
    resetWriteReviewLedger();
    expect(pushWriteReview(reviewOf())).toBe(true);
    expect(pushWriteReview(reviewOf())).toBe(false);
    expect(claimWriteReview([`${ROOT}/top.v`], 'tc-a')).not.toBeNull();
  });
});

describe('R585 ② 认领：FIFO＋幂等（同档两笔不串台）', () => {
  beforeEach(() => resetWriteReviewLedger());
  it('同一颗档连写两次＝两张卡按到档先后各拿一份', () => {
    pushWriteReview(reviewOf({ traceId: 'tr-1', old: 'a\n', new: 'b\n' }), T0);
    pushWriteReview(reviewOf({ traceId: 'tr-2', old: 'b\n', new: 'c\n' }), T0 + 1000);
    const first = facadeReview({ stdout: JSON.stringify({ uri: `${ROOT}/top.v`, bytes: 2 }) }, 'tc-1');
    const second = facadeReview({ stdout: JSON.stringify({ uri: `${ROOT}/top.v`, bytes: 2 }) }, 'tc-2');
    expect(first?.traceId, '先渲染的卡该拿先落笔那一笔').toBe('tr-1');
    expect(second?.traceId, '后渲染的卡该拿后落笔那一笔').toBe('tr-2');
  });
  it('同一张卡反复渲染（StrictMode 双跑/重渲染）＝幂等，⛔ 抢走别人那一份', () => {
    pushWriteReview(reviewOf({ traceId: 'tr-1', old: 'a\n', new: 'b\n' }), T0);
    pushWriteReview(reviewOf({ traceId: 'tr-2', old: 'b\n', new: 'c\n' }), T0 + 1000);
    const r = { stdout: JSON.stringify({ uri: `${ROOT}/top.v` }) };
    expect(facadeReview(r, 'tc-1')?.traceId).toBe('tr-1');
    expect(facadeReview(r, 'tc-1')?.traceId, '二次渲染⛔ 换一份').toBe('tr-1');
    expect(facadeReview(r, 'tc-2')?.traceId).toBe('tr-2');
  });
  it('R615／#28 空 claimId＝匿名认领：重渲染幂等，⛔ 丢审阅面', () => {
    pushWriteReview(reviewOf({ traceId: 'tr-1', old: 'a\n', new: 'b\n' }), T0);
    const r = { stdout: JSON.stringify({ uri: `${ROOT}/top.v` }) };
    expect(facadeReview(r, '')?.traceId, '空串首认也该拿到那份').toBe('tr-1');
    // 老形真红：mine 臂被 `claimId &&` 短路 ⇒ 找回失败；open 臂见槽已被自己认领 ⇒ null＝审阅面丢。
    expect(facadeReview(r, '')?.traceId, '重渲染⛔ 丢面（两臂不同名那族）').toBe('tr-1');
  });
  it('R615／#28 一名一空并存＝各归各；空认领⛔ 抢走有名分那一份', () => {
    pushWriteReview(reviewOf({ traceId: 'tr-1', old: 'a\n', new: 'b\n' }), T0);
    pushWriteReview(reviewOf({ traceId: 'tr-2', old: 'b\n', new: 'c\n' }), T0 + 1000);
    const r = { stdout: JSON.stringify({ uri: `${ROOT}/top.v` }) };
    expect(facadeReview(r, 'tc-1')?.traceId).toBe('tr-1');
    expect(facadeReview(r, '')?.traceId, '空认领该拿剩下的那笔').toBe('tr-2');
    expect(facadeReview(r, '')?.traceId, '重渲染⛔ 换到有名分那笔').toBe('tr-2');
  });
  it('没入账的卡⛔ 认领到东西（⛔ 拿别颗档的 diff 冒充）', () => {
    pushWriteReview(reviewOf(), T0);
    expect(claimWriteReview([`${ROOT}/other.v`], 'tc-x')).toBeNull();
    expect(claimWriteReview([], 'tc-x')).toBeNull();
  });
});

describe('R585 ③ 配对真源＝卡面 stdout 那颗落点串', () => {
  beforeEach(() => resetWriteReviewLedger());
  it('门面写回包形（绝对 uri，正斜杠）＝认得（真窗实锤那颗裸 result）', () => {
    expect(reviewKeysOfStdout('{"bytes":46,"created":false,"uri":"D:/a/b.v"}')).toEqual(['D:/a/b.v']);
  });
  it('回退面回包形（根相对 path，没 uri）＝认得（rel 那半条腿）', () => {
    expect(reviewKeysOfStdout('{"path":"a.v","bytes":9,"restoredFrom":3}')).toEqual(['a.v']);
  });
  it('非 JSON／没落点＝空（⛔ 猜一颗路径）', () => {
    expect(reviewKeysOfStdout('ok=true bytes=42')).toEqual([]);
    expect(reviewKeysOfStdout('')).toEqual([]);
    expect(reviewKeysOfStdout(undefined)).toEqual([]);
    expect(reviewKeysOfStdout('{"bytes":46}')).toEqual([]);
  });
  it('⛔ 拿模型实参原形当键：`./top.v` 配不上 `top.v`（第三份形＝R581 判死的那族）', () => {
    pushWriteReview(reviewOf(), T0);
    expect(claimWriteReview(['./top.v'], 'tc-1')).toBeNull();
  });
});

describe('R585 ④ 装载臂：只吃 writeReview 那颗 op', () => {
  beforeEach(() => {
    resetWriteReviewLedger();
    (globalThis as { window?: EventTarget }).window = new FakeWindow();   // 装载前先把窗摆好（node 环境无 window）
    installWriteReviewLedger();
  });
  function push(data: unknown): void {
    (globalThis as { window: EventTarget }).window.dispatchEvent(new MessageEvent('message', { data }));
  }
  it('垫片转来的 writeReview＝入账并可认领', () => {
    push({ vvh: 'push', op: 'writeReview', event: reviewOf() });
    expect(facadeReview({ stdout: JSON.stringify({ uri: `${ROOT}/top.v` }) }, 'tc-1')?.traceId).toBe('tr-1');
  });
  it('op:agent／op:approval／vvh:res ⛔ 入账（别颗通道⛔ 串进这本账）', () => {
    for (const data of [
      { vvh: 'push', op: 'agent', event: { type: 'shell', stdout: '{"uri":"D:/proj/top.v"}' } },
      { vvh: 'push', op: 'approval', event: { approvalId: 'a1', tool: 'fs.writeTextFile', diff: { old: 'a', new: 'b' } } },
      { vvh: 'res', op: 'writeReview', id: 'x' },
      { vvh: 'push', op: 'writeReview' },
      { vvh: 'push', op: 'writeReview', event: { garbage: true } },
    ]) push(data);
    expect(claimWriteReview([`${ROOT}/top.v`], 'tc-1'), '非 writeReview 推送⛔ 产审阅面').toBeNull();
  });
});

describe('R585 ⑤ TTL 与账帽', () => {
  beforeEach(() => resetWriteReviewLedger());
  it('过时限的旧审阅面⛔ 再被认领（也⛔ 无限期占账）', () => {
    pushWriteReview(reviewOf({ traceId: 'tr-old' }), 0);
    const late = Date.now() + WRITE_REVIEW_TTL_MS + 1000;
    expect(claimWriteReview([`${ROOT}/top.v`], 'tc-new', late), '过 TTL＝这份已不属于刚看见那一枪').toBeNull();
  });
  it('超账帽只留最新那批（⛔ 无界涨）', () => {
    for (let i = 0; i < WRITE_REVIEW_CAP + 20; i++) {
      pushWriteReview(reviewOf({ traceId: `tr-${i}`, rel: `f${i}.v`, uri: `${ROOT}/f${i}.v`, new: `n${i}` }), T0 + i);
    }
    expect(claimWriteReview([`${ROOT}/f0.v`], 'tc-0'), '最老那批该被挤出去').toBeNull();
    expect(claimWriteReview([`${ROOT}/f${WRITE_REVIEW_CAP + 19}.v`], 'tc-last')).not.toBeNull();
  });
  it('89-1 超帽先裁未认领槽：先出卡已认领的审阅面⛔ 被 slice(-64) 裁掉', () => {
    for (let i = 0; i < WRITE_REVIEW_CAP; i++) {
      pushWriteReview(reviewOf({ traceId: `tr-${i}`, rel: `f${i}.v`, uri: `${ROOT}/f${i}.v`, new: `n${i}` }), T0 + i);
    }
    expect(claimWriteReview([`${ROOT}/f0.v`], 'card-0'), '最老槽先被卡认领').not.toBeNull();
    pushWriteReview(reviewOf({ traceId: 'tr-new', rel: 'new.v', uri: `${ROOT}/new.v`, new: 'n-new' }), T0 + WRITE_REVIEW_CAP);
    expect(claimWriteReview([`${ROOT}/f0.v`], 'card-0'), '同卡重渲染还能认回同一份').not.toBeNull();
    expect(claimWriteReview([`${ROOT}/f1.v`], 'card-1'), '该裁的是最老未认领槽').toBeNull();
  });
});

describe('R585 ⑥ 订阅面（推送晚于卡到位那一族要能翻新）', () => {
  beforeEach(() => resetWriteReviewLedger());
  it('入账＝版本号一跳；重复入账（同 traceId）⛔ 跳（⛔ 每拍新对象＝浅比永不等）', () => {
    let hits = 0;
    const off = subscribeWriteReview(() => { hits += 1; });
    const v0 = writeReviewVersion();
    pushWriteReview(reviewOf(), T0);
    expect(writeReviewVersion(), '入账该翻新').toBeGreaterThan(v0);
    expect(hits).toBe(1);
    pushWriteReview(reviewOf(), T0);
    expect(hits, '重投⛔ 再吵一次渲染').toBe(1);
    off();
    pushWriteReview(reviewOf({ traceId: 'tr-2' }), T0 + 1000);
    expect(hits, '退订后⛔ 还响').toBe(1);
  });
});

describe('R585 ⑦ 接线在册（源钉：两张脸一张卡）', () => {
  const panel = () => readFileSync(resolve(__dirname, '../../src/app/AIPanel.tsx'), 'utf8').split('mod tests')[0];
  const boot = () => readFileSync(resolve(__dirname, '../../src/app/hostDockBoot.ts'), 'utf8');
  const ledger = () => readFileSync(resolve(__dirname, '../../src/app/writeReviewLedger.ts'), 'utf8');

  it('卡片走认领臂，且审阅面进的是**那张已存在卡**的 diffReview 槽', () => {
    const src = panel();
    expect(src).toContain("import { useFacadeReview } from './writeReviewLedger'");
    expect(src, '⛔ 另起一张卡＝先认领').toMatch(/const facade = useFacadeReview\(res,/);
    const slot = src.slice(src.indexOf('const facade = useFacadeReview'), src.indexOf('const userRowStyle'));
    expect(slot.match(/<DiffReviewCard/g), '审阅面只该挂进 diffReview 槽（一张卡两处脸）').toHaveLength(2);
    expect(slot, '⛔ 给门面写新造一张独立卡').not.toMatch(/<ToolCallMessagePart|new ToolCard|push\(\{[^}]*type: 'tool-call'/);
  });
  it('boot 装载在册（面板开合⛔ 漏账）', () => {
    const src = boot();
    expect(src).toContain("import { installWriteReviewLedger } from './writeReviewLedger'");
    expect(src).toMatch(/installWriteReviewLedger\(\);/);
  });
  it('账侧⛔ 碰 DOM／⛔ 自己写盘（写回归 DiffReviewCard 那颗本体）', () => {
    const src = ledger();
    expect(src).not.toMatch(/document\.|querySelector|localStorage/);
    expect(src).not.toMatch(/bridgeWriteTextFile|invoke\(/);
  });
});
