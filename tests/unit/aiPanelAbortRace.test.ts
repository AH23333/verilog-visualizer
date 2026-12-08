/**
 * F1（15 号档甲·F1）尺：**取消落在现场采集窗口内＝整轮无头执行**的竞态闸（行为级——真跑
 * agentAdapterRun 生成器，⛔ 只读源断言）。
 *  · 病根：`await collectAgentContext(...)` 在 abort 监听注册**之前**＝采集窗内取消时监听挂
 *    在 abort 派发之后（DOM 语义：永不触发）→ host.run 照发 → 首帧 yield 即被 runtime
 *    return() 收掉 → abort 分支整段跳过 → agent_oc_abort 永不发出——那一轮跑完全程：文件真改、
 *    检查点真记、审批卡照弹，消息以 cancelled 空壳收场。
 *  · 修：aborted 检查前置两道——进场一道（检查①）、采集之后监听注册之前的同步块一道（检查②）；
 *    host 侧同病（F12·进场即 aborted＝rpc 不发）另有主人（agentHostAbort.test.ts ④）。
 *  · 测法：agentContext 全桩成**可控采集窗**（deferred 把生成器泊在窗口里），真 AbortController
 *    在窗内 abort——证人＝「host.run 未被调（agentRun rpc 零次）＋生成器零帧收场」。
 * @vitest-environment node
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../../src/lib/host/vscodeHost', () => ({ rpc: vi.fn(async () => undefined) }));

// AIPanel 导入链的模块级副作用一并隔掉（desktop.ts 模块尾自装 approvalClient／ideBus 挂窗
// 总线／i18n 读环境／threadStore 摸 localStorage）——本尺只咬 agentAdapterRun，组件面全不渲染。
vi.mock('../../src/lib/host/desktop', () => ({
  bridgeStatus: vi.fn(async () => ({ agent: { rows: [] } })),
  bridgeChildrenOf: vi.fn(async () => []),
  desktopInvoke: vi.fn(async () => undefined),
  desktopAgentAbort: vi.fn(async () => false),
  desktopAgentRunState: vi.fn(async () => 'unknown'),
}));
vi.mock('../../src/i18n', () => ({ t: (key: string) => key }));
vi.mock('../../src/app/DiffReviewCard', () => ({ default: () => null }));
vi.mock('../../src/app/CheckpointDock', () => ({ CheckpointDock: () => null }));
vi.mock('../../src/app/threadStore', () => ({
  aiThreadStorage: { getSessionBinding: vi.fn(async () => ({ localThreadId: 'default', sessionMode: 'latest' })), bindOcSession: vi.fn(async () => true) },
  subscribeAiThreadReset: () => () => {},
}));
vi.mock('../../src/app/ideBus', () => ({ requestIdeOpen: vi.fn() }));
vi.mock('../../src/hooks/useTransientNote', () => ({
  useTransientNote: () => ({ note: null, flashNote: () => {}, holdNote: () => {} }),
}));
// 可控采集窗：collectMock 换 deferred 实现即把生成器泊进窗口（F1 的病窗）。
const { collectMock, enabledMock } = vi.hoisted(() => ({
  collectMock: vi.fn(),
  enabledMock: vi.fn(() => true),
}));
vi.mock('../../src/app/agentContext', () => ({
  collectAgentContext: collectMock,
  isContextInjectEnabled: enabledMock,
  setContextInjectEnabled: vi.fn(),
}));

// node 环境没有 window：手装一颗（getAgentHost 问 acquireVsCodeApi 在不在）。
// 事件注入走 dispatchEvent(MessageEvent)——agentHost 总线真链。
class FakeWindow extends EventTarget {
  acquireVsCodeApi(): unknown { return {}; }
}
(globalThis as { window?: unknown }).window = new FakeWindow();

import { agentAdapterRun } from '../../src/app/AIPanel';
import { createAgentStopController } from '../../src/app/useAgentStop';
import { rpc } from '../../src/lib/host/vscodeHost';
import { desktopAgentAbort } from '../../src/lib/host/desktop';
import type { AgentEvent } from '../../src/lib/host/agentHost';
import type { ChatModelRunResult, ThreadUserMessage } from '@assistant-ui/react';

const rpcMock = vi.mocked(rpc);
const ocAbortMock = vi.mocked(desktopAgentAbort);
/** 第 i 轮 run 的 sessionId（rpc('agentRun', { sessionId, … }) 落账里读——sid 是 host 内部生成的）。 */
const sidOf = (i: number): string => (rpcMock.mock.calls[i]?.[1] as { sessionId?: string } | undefined)?.sessionId ?? '';

function pushAgentEvent(e: AgentEvent): void {
  (globalThis as { window: EventTarget }).window.dispatchEvent(new MessageEvent('message', { data: { vvh: 'push', op: 'agent', event: e } }));
}

/** 一颗只带正文文本的用户消息（lastUserText 读的面——喂给 adapter 的 prompt 真源）。 */
function userMsg(text: string): ThreadUserMessage {
  return {
    id: `m-${text}`,
    createdAt: new Date(0),
    role: 'user',
    content: [{ type: 'text', text }],
    attachments: [],
    metadata: { custom: {} },
  };
}

function startRun(
  text: string,
  signal: AbortSignal,
  stop = createAgentStopController({ supported: true }),
): AsyncGenerator<ChatModelRunResult, void> {
  const msg = userMsg(text);
  return agentAdapterRun({ messages: [msg], runConfig: {}, abortSignal: signal, context: {}, unstable_getMessage: () => msg }, stop);
}

/** 取一帧 yield（done 即抛——next().value 的联合型含 TReturn=void，这里只要 yield 帧，窄化靠
 *  r.done 判别，⛔ as）。 */
async function nextFrame(gen: AsyncGenerator<ChatModelRunResult, void>): Promise<ChatModelRunResult> {
  const r = await gen.next();
  if (r.done) throw new Error('生成器提前收场——等帧时 done');
  return r.value;
}

/** 收帧至终态。done 落在生成器泊 wake 上时会先补拍一帧 running 再 complete（await 恢复点在
 *  循环体内不重查 settled——真 runtime 逐帧消费、终帧定态，非 adapter 病）；微任务两种排序
 *  （先 .then 后恢复＝直达 complete／先恢复后 .then＝补拍一拍 running）都收得拢。 */
async function drainComplete(gen: AsyncGenerator<ChatModelRunResult, void>): Promise<ChatModelRunResult> {
  for (let i = 0; i < 8; i++) {
    const f = await nextFrame(gen);
    if (f.status?.type !== 'running') return f;
  }
  throw new Error('8 帧未到终态——生成器没有收口');
}

beforeEach(() => {
  rpcMock.mockReset().mockResolvedValue(undefined);
  ocAbortMock.mockReset().mockResolvedValue(false);
  collectMock.mockReset();
  enabledMock.mockReset().mockReturnValue(true);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('agentAdapterRun：F1 取消竞态（15 号档甲·F1——采集窗内取消＝一枪未发）', () => {
  it('① 取消落在采集窗内＝host.run 未调（agentRun rpc 零次）＋生成器零帧收场（旧行为：整轮无头执行——文件真改、检查点真记、审批卡照弹，屏上却报「已停止」）', async () => {
    // 可控采集窗：泊住生成器，等 abort 落窗内再放行
    let release!: () => void;
    collectMock.mockImplementation(() => new Promise<void>((r) => { release = r; }));
    const ctrl = new AbortController();
    const gen = startRun('hi', ctrl.signal);
    const first = gen.next();
    await vi.waitFor(() => expect(collectMock, '生成器已泊进采集窗（F1 的病窗）').toHaveBeenCalled());
    ctrl.abort(); // 取消落在窗口内——旧实现从这里开始无头跑全程
    release();    // 采集返回
    const r = await first;
    expect(r.done, '直接收场（零帧——aborted 轮的 yield 本就会被 runtime 丢弃）').toBe(true);
    expect(rpcMock, 'host.run 未调＝agentRun rpc 一枪未发（无头整轮的闸）').not.toHaveBeenCalled();
    expect(ocAbortMock, 'agent_oc_abort 未发（没有轮次起跑，无需杀）').not.toHaveBeenCalled();
  });

  it('② 进场即 aborted＝采集都不做＋一枪未发（F1 检查①——调用方侧先于 F12 host 闸收口）', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const gen = startRun('hi', ctrl.signal);
    const r = await gen.next();
    expect(r.done).toBe(true);
    expect(collectMock, '采集窗都没进（检查①在最前面）').not.toHaveBeenCalled();
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it('③ 采集炸（collect reject）且未 abort＝照发不带现场（⛔ 拦发话的老口径零回归）', async () => {
    collectMock.mockRejectedValue(new Error('采集炸了'));
    const ctrl = new AbortController();
    const gen = startRun('hi', ctrl.signal);
    const f1 = await nextFrame(gen);
    expect(f1.content, '首帧空壳照落（发话后助手消息立刻在线程里）').toEqual([]);
    expect(rpcMock, 'host.run 照调（采集炸＝照发不带，⛔ 拦发话）').toHaveBeenCalledTimes(1);
    expect(rpcMock.mock.calls[0]?.[1], 'context 缺席＝「没采」与「采了但空」分得开（⛔ 带空壳）').not.toHaveProperty('context');
    pushAgentEvent({ sessionId: sidOf(0), type: 'done', exitCode: 0 });
    const fin = await drainComplete(gen);
    expect(fin.status?.type, '「（这轮没有输出。）」complete 收口——正常路零回归').toBe('complete');
    expect(fin.content?.[0]).toMatchObject({ type: 'text' });
  });

  it('⑤ 真运行中取消＝把当前 host.run 的 sessionId 原样交给停止桥；killed 才进入 stopped', async () => {
    collectMock.mockResolvedValue(undefined);
    ocAbortMock.mockResolvedValueOnce(true);
    const stop = createAgentStopController({ supported: true });
    const ctrl = new AbortController();
    const gen = startRun('stop me', ctrl.signal, stop);
    await nextFrame(gen);
    const sid = sidOf(0);
    ctrl.abort();
    const r = await gen.next();
    expect(r.done).toBe(true);
    expect(ocAbortMock).toHaveBeenCalledTimes(1);
    expect(ocAbortMock).toHaveBeenCalledWith(sid);
    expect(stop.getState().phase, '只有 killed 回执允许 stopped').toBe('stopped');
  });

  it('⑥ false＝no-channel 未确认，不能把本地 cancelled 画成「已停止」', async () => {
    collectMock.mockResolvedValue(undefined);
    ocAbortMock.mockResolvedValueOnce(false);
    const stop = createAgentStopController({ supported: true });
    const ctrl = new AbortController();
    const gen = startRun('stop me', ctrl.signal, stop);
    await nextFrame(gen);
    ctrl.abort();
    expect((await gen.next()).done).toBe(true);
    expect(stop.getState()).toMatchObject({ phase: 'unconfirmed', reason: 'no-channel' });
    expect(stop.canSend(), '后台可能仍在跑＝禁止再发一轮').toBe(false);
  });

  it('⑦ 回执悬挂超过 2 秒＝timeout 未确认，保留同一 session 可重试', async () => {
    vi.useFakeTimers();
    collectMock.mockResolvedValue(undefined);
    ocAbortMock.mockReturnValueOnce(new Promise<boolean>(() => {}));
    const stop = createAgentStopController({ supported: true });
    const ctrl = new AbortController();
    const gen = startRun('stop me', ctrl.signal, stop);
    await nextFrame(gen);
    const sid = sidOf(0);
    ctrl.abort();
    const ending = gen.next();
    await vi.advanceTimersByTimeAsync(2000);
    expect((await ending).done).toBe(true);
    expect(stop.getState()).toMatchObject({ phase: 'unconfirmed', reason: 'timeout', sessionId: sid });
    ocAbortMock.mockResolvedValueOnce(true);
    await stop.stop();
    expect(ocAbortMock.mock.calls.map(([id]) => id)).toEqual([sid, sid]);
    expect(stop.getState().phase).toBe('stopped');
  });

  it('⑨ 确认停止时，已交付的待审批工具卡同对象收口，不留下“运行中…”僵尸', async () => {
    collectMock.mockResolvedValue(undefined);
    ocAbortMock.mockResolvedValueOnce(true);
    const stop = createAgentStopController({ supported: true });
    const ctrl = new AbortController();
    const gen = startRun('stop approval', ctrl.signal, stop);
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'tool_use', tool: 'circuits.editGraph', command: 'circuits.editGraph → sandbox.djs', toolCallId: 'edit' });
    await nextFrame(gen);
    pushAgentEvent({ sessionId: sid, type: 'approval', approvalId: 'abort-approval', tool: 'circuits.editGraph' });
    const waiting = await nextFrame(gen);
    const delivered = (waiting.content ?? []).find((p) => p.type === 'tool-call') as { isAwaitingApproval?: boolean; result?: unknown; isPreliminary?: boolean };
    expect(delivered.isAwaitingApproval).toBe(true);
    ctrl.abort();
    expect((await gen.next()).done).toBe(true);
    expect(delivered.isAwaitingApproval, 'killed 回执后审批等待状态解除').toBe(false);
    expect(delivered.result, '无结果工具同对象补终态，已交付帧不再显示运行中').toEqual({ why: '这一轮在结果回来前就结束了。', incomplete: true });
    expect(delivered.isPreliminary).toBe(false);
  });

  it('④ 不 abort 的正常轮：事件进块＋complete 收口（F1 前置检查只拦 aborted，⛔ 伤正常路）', async () => {
    collectMock.mockResolvedValue(undefined);
    const ctrl = new AbortController();
    const gen = startRun('hi', ctrl.signal);
    const f1 = await nextFrame(gen);
    expect(f1.content).toEqual([]);
    expect(rpcMock, '正常轮 host.run 照调').toHaveBeenCalledTimes(1);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'text', text: 'hello' });
    const f2 = await nextFrame(gen);
    expect(f2.content, 'text 事件并入块（NDJSON 翻译真链）').toEqual([{ type: 'text', text: 'hello' }]);
    pushAgentEvent({ sessionId: sid, type: 'done', exitCode: 0 });
    const fin = await drainComplete(gen);
    expect(fin.status?.type).toBe('complete');
    expect(fin.content).toEqual([{ type: 'text', text: 'hello' }]);
    expect(ocAbortMock, '正常轮不碰 agent_oc_abort').not.toHaveBeenCalled();
  });

  it('④b watchdog 提示按 text 契约并入助手正文，message-only 不冒充可见提示', async () => {
    collectMock.mockResolvedValue(undefined);
    const ctrl = new AbortController();
    const gen = startRun('watchdog text contract', ctrl.signal);
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'text', text: '这轮 120 秒没有进展（已请求中止）' });
    const visible = await nextFrame(gen);
    expect(visible.content, 'watchdog 文本事件必须进助手正文').toEqual([
      { type: 'text', text: '这轮 120 秒没有进展（已请求中止）' },
    ]);
    pushAgentEvent({ sessionId: sid, type: 'text', message: 'R102_MESSAGE_ONLY' } as AgentEvent);
    const unchanged = await nextFrame(gen);
    expect(unchanged.content, 'message-only 不是 text 事件的正文契约').toEqual(visible.content);
    pushAgentEvent({ sessionId: sid, type: 'done', exitCode: 0 });
    const fin = await drainComplete(gen);
    expect(fin.content).toEqual(visible.content);
  });

  it('⑧ 停止脸由共享回执状态驱动：cancelled 本身不再冒充已停止，未确认可重试', () => {
    const src = readFileSync(join(__dirname, '../../src/app/AIPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    const badge = src.slice(src.indexOf('function StoppedBadge'), src.indexOf('function EmptyRunningHint'));
    expect(badge, 'killed 才允许显示已停止').toContain("stop.phase === 'stopped'");
    expect(badge, '本地 cancelled 不是进程死亡回执').not.toContain("st?.reason === 'cancelled'");
    expect(src, '未确认明确上屏').toContain('t(AGENT_STOP_UNCONFIRMED)');
    expect(src, '保留重试停止动作').toContain('t(AGENT_STOP_RETRY)');
    expect(src, '重试仍走同一共享 controller').toContain('agentStop.controller.stop()');
  });
});
