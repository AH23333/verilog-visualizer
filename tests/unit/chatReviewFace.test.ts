/**
 * R590（#19）：ChatPanel 那一侧的**门面写审阅面**认领臂（`src/canvas/chatReviewFace.tsx`）。
 *
 * 立案（真读源码后的事实，⛔ 沿用 R585 的口头假设）：宿主推送腿已在册（`extension/src/dispatch.ts:126-129`
 * 往每颗画布 post `op:'writeReview'`、`toolRegistry.ts:484-503` 写前算好形状、装载腿随
 * `installHostDocks()` 在两壳都装），而**消费端只有工作台 AI 面板那张脸**（`AIPanel.tsx:793-817`）——
 * ChatPanel 的 `AgentToolCard` 从来没递过 `diffReview` 那颗槽（`AgentToolCard.tsx:22/62/124` 槽在、
 * 无人填）⇒ 同一份账在画布那张卡上白躺到 TTL＝门面写看不见被盖掉的是什么、也没有「丢弃这块」的手
 * （R581 那颗 P1 在另一张脸上的原样复现）。
 *
 * ⚠ 一处纠偏（写在账上，免得下一批照旧假设跑）：`CanvasApp.tsx:697` 的门是
 * `isDesktopShell() && !embedded && chatOpen`——**ChatPanel 只长在桌面壳的独立画布页**（R344 用户硬尺②），
 * 扩展 webview 里根本没这张脸。所以本批给扩展壳做的是**动手腿的能力分岔**（`reviewIo.test.ts`）
 * ＋把审阅面在同一条账的**另一张脸**上补齐（本档）；至于扩展壳自己那张 agent 脸（今天不存在），
 * ⛔ 本批发明——那要动 R344 那颗硬尺，属于用户拍板范围。
 *
 * 这把尺要咬住的四处：
 *  ① 没推送／配不上＝`undefined`（⛔ 造一份假 diff，也⛔ 摆一张点了打空的卡）；
 *  ② 认领 id 必须**稳定**：账侧 `claimWriteReview` 的「已是我的」那一臂写的是 `claimId && …`，
 *     空串行键在重渲染时会重新排队、第二次就领不到（槽已 claimed 不再算 open）——ChatPanel 的行
 *     没有 toolCallId 是常态，故退化成 `'chat#'+行号`；
 *  ③ 呈现件＝桌面那颗 `DiffReviewCard` 本体（`writeReviewLedger.test.ts:202/213` 钉「一颗本体、
 *     写回不落账侧」），⛔ 第二份呈现件；
 *  ④ 双卡同档不串台（FIFO 到档先后各领一份）。
 */
import { readFileSync } from 'node:fs';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DiffReviewCard from '../../src/app/DiffReviewCard';
import { AgentToolCard, type AgentToolResult } from '../../src/app/AgentToolCard';
import { chatClaimId, chatReviewFace } from '../../src/canvas/chatReviewFace';
import { resetWriteReviewLedger, pushWriteReview } from '../../src/app/writeReviewLedger';

function push(over: Partial<{ traceId: string, rel: string, uri: string, old: string, new: string }> = {}): void {
  const ok = pushWriteReview({
    traceId: over.traceId ?? 't1',
    tool: 'fs.writeTextFile',
    rel: over.rel ?? 'examples/alu_top.v',
    uri: over.uri ?? 'file:///proj/examples/alu_top.v',
    old: over.old ?? 'module a;\nendmodule\n',
    new: over.new ?? 'module a;\n// touched\nendmodule\n',
  });
  expect(ok, '夹具本身要入账（否则整档测的是空气）').toBe(true);
}

/** 门面写成功回包（那颗裸 result）在卡面上的样子。 */
function card(opts: { uri?: string, path?: string, junk?: boolean, toolCallId?: string } = {}) {
  const stdout = opts.junk
    ? 'written ok (no json here'
    : JSON.stringify(opts.path ? { path: opts.path } : { uri: opts.uri ?? 'file:///proj/examples/alu_top.v' });
  return { result: { stdout }, toolCallId: opts.toolCallId };
}

afterEach(() => { resetWriteReviewLedger(); vi.restoreAllMocks(); });

describe('R590 chatReviewFace：画布那张卡的审阅面认领', () => {
  it('① 账上没有推送＝整槽不递（那张卡照旧只有回执，⛔ 假 diff）', () => {
    expect(chatReviewFace(card(), 0)).toBeUndefined();
  });

  it('①b 卡面 stdout 认不出 JSON＝不猜落点（⛔ 拿"大概是这颗档"配一份 diff）', () => {
    push();
    expect(chatReviewFace(card({ junk: true }), 0)).toBeUndefined();
  });

  it('② 推送入账后＝摆出桌面那颗本体，且三份文本按事件原样递进去', () => {
    push();
    const el = chatReviewFace(card(), 3) as { type: unknown, props: Record<string, string> };
    expect(el.type, '⛔ 第二份呈现件（审阅面只有一颗本体）').toBe(DiffReviewCard);
    expect(el.props.path).toBe('examples/alu_top.v');
    expect(el.props.oldText).toBe('module a;\nendmodule\n');
    expect(el.props.content).toContain('// touched');
  });

  it('③ 同一张卡反复渲染认领同一份（StrictMode 双渲染/推送迟到后的重渲染都要稳）', () => {
    push();
    const first = chatReviewFace(card({ toolCallId: 'call_9' }), 0);
    const second = chatReviewFace(card({ toolCallId: 'call_9' }), 0);
    expect(first).toBeDefined();
    expect((second as { props: Record<string, string> }).props.content).toBe('module a;\n// touched\nendmodule\n');
  });

  it('④ 没有 toolCallId（ChatPanel 的常态）＝行键稳定，第二次重渲染⛔ 丢脸', () => {
    push();
    expect(chatClaimId({}, 7)).toBe('chat#7');
    expect(chatClaimId({ toolCallId: 'c1' }, 7)).toBe('c1');
    expect(chatClaimId({ toolCallId: '' }, 7), '空串 toolCallId 不算认领键').toBe('chat#7');
    const a = chatReviewFace(card(), 7);
    const b = chatReviewFace(card(), 7);
    expect(a, '第一次要出脸').toBeDefined();
    expect(b, '账变了重渲染，同一行必须还拿到那一份（旧形：匿名认领第二次就排队失败）').toBeDefined();
    expect((b as { props: Record<string, string> }).props.path).toBe((a as { props: Record<string, string> }).props.path);
  });

  it('⑤ 同一颗档连写两枪＝两张行卡按到档先后各领一份（⛔ 串台：两行显示同一份 diff）', () => {
    push({ traceId: 't1', old: 'a\n', new: 'b\n' });
    push({ traceId: 't2', old: 'b\n', new: 'c\n' });
    const first = chatReviewFace(card(), 0) as { props: Record<string, string> };
    const second = chatReviewFace(card(), 1) as { props: Record<string, string> };
    expect(first.props.content).toBe('b\n');
    expect(second.props.content).toBe('c\n');
  });

  it('⑥ restoreSnapshot 那一型回包只有 path（rel）＝同样配得上（配对真源＝uri/rel 两颗，⛔ 只认 uri）', () => {
    push({ traceId: 't9', uri: 'file:///proj/other.v', rel: 'examples/alu_top.v' });
    const el = chatReviewFace(card({ path: 'examples/alu_top.v' }), 0) as { props: Record<string, string> };
    expect(el.props.path).toBe('examples/alu_top.v');
  });
});

describe('R590 真渲染（DOM 面——⛔ 只钉源码字面就当验过）', () => {
  /** 假腿：记录调用，⛔ 真摸宿主（宿主在 node 里也没有）。 */
  const legs = (del: boolean): Record<string, ReturnType<typeof vi.fn>> => ({
    read: vi.fn(async () => 'module a;\n// touched\nendmodule\n'),
    write: vi.fn(async () => ({})),
    ...(del ? { del: vi.fn(async () => ({})) } : {}),
  });
  /** ⛔ 写成 .tsx：`vitest.config.ts` 的 include 只有 `*.test.ts`/`*.test.mjs`——
   *  加一颗 .tsx 文件＝这颗尺静默不参与全量（比红更坏）。故走 createElement。 */
  const ssr = (el: ReactElement): string => renderToStaticMarkup(el);

  // `chatReviewFace` 交出的卡片不带注入腿 ⇒ 卡片自己走 `reviewIo()` → `resolve()` → `isDesktopShell()`，
  // 而那颗读的是 `window.__TAURI__`。生产里这颗组件只长在 webview（window 必在），本档跑在 node 环境
  // ⇒ 垫一颗 window（⛔ 为此把 isDesktopShell 改成"没有 window 也算扩展壳"——那是拿测试便利改产品判据）。
  beforeEach(() => { vi.stubGlobal('window', {} as never); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('审阅面真长进那张工具卡里（diffReview 槽非空＝卡 DOM 里看得见 [data-vv-diff-review]）', () => {
    push();
    const html = ssr(createElement(AgentToolCard, {
      toolName: 'fs.writeTextFile',
      args: {},
      result: { stdout: '{"uri":"file:///proj/examples/alu_top.v"}' } as AgentToolResult,
      diffReview: chatReviewFace(card(), 0),
    }));
    expect(html, '槽递了脸而卡 DOM 里没有＝那颗槽是死的（ChatPanel 今天接的就是这颗槽）').toContain('data-vv-diff-review');
    expect(html).toContain('逐块审阅');
    expect(html).toContain('丢弃这块');
  });

  it('没有审阅面时卡 DOM 里⛔ 冒出半张脸', () => {
    const html = ssr(createElement(AgentToolCard, {
      toolName: 'fs.writeTextFile',
      args: {},
      result: { stdout: 'no json' } as AgentToolResult,
      diffReview: chatReviewFace(card(), 0),
    }));
    expect(html).not.toContain('data-vv-diff-review');
  });

  it('全新文件（old 空）：有删档腿才出「丢弃这份新文件」，无腿＝整张脸不出（⛔ 按不动的假钮）', () => {
    const props = { path: 'new.v', oldText: '', content: 'x\n' };
    const withDel = ssr(createElement(DiffReviewCard, { ...props, io: legs(true) as never }));
    expect(withDel).toContain('data-vv-diff-review');
    expect(withDel).toContain('全新文件');
    expect(withDel).toContain('data-vv-review-discard-file');
    const withoutDel = ssr(createElement(DiffReviewCard, { ...props, io: legs(false) as never }));
    expect(withoutDel, '扩展壳那一臂不该摆出一张点了打空的脸').toBe('');
  });

  it('改动态（old 非空）两壳都出脸，且脸同形状——只是腿不同（#19 要的「与桌面同形状」）', () => {
    const props = { path: 'a.v', oldText: 'module a;\nendmodule\n', content: 'module a;\n// touched\nendmodule\n' };
    for (const del of [true, false]) {
      const html = ssr(createElement(DiffReviewCard, { ...props, io: legs(del) as never }));
      expect(html, `del=${del} 那臂本该有逐块审阅脸`).toContain('data-vv-diff-review');
      expect(html).toContain('逐块审阅');
      expect(html).toContain('data-vv-review-discard');
    }
  });
});

describe('R590 接线钉（源面——真窗里这两处最难演，故钉在源码上）', () => {
  const read = (rel: string): string => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');

  it('ChatPanel 递槽＋订阅账＋把版本号落成可测钩子（⛔ 死值假钩子）', () => {
    const src = read('src/canvas/ChatPanel.tsx');
    expect(src).toContain('diffReview={chatReviewFace(m, i)}');
    expect(src).toMatch(/useSyncExternalStore\(\s*subscribeWriteReview,\s*writeReviewVersion,\s*writeReviewVersion\s*\)/);
    expect(src).toMatch(/data-vv-chat-review-epoch=\{reviewEpoch\}/);
  });

  it('卡片⛔ 再直摸桌面桥（动手腿交 reviewIo），且无 crud 的壳不出「删这份新文件」那张脸', () => {
    const src = read('src/app/DiffReviewCard.tsx');
    expect(src, '三颗 deskLocal 桥不该再出现在这颗组件里').not.toMatch(/bridgeReadAnyText|bridgeWriteTextFile|bridgeDeletePath/);
    expect(src).toContain("from './reviewIo'");
    expect(src).toMatch(/shape === 'full' && !legs\.del/);
  });
});
