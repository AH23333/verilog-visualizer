/**
 * F2/F4（15 号档乙）尺：**工具卡配对真源＝toolCallId**（行为级——真跑 agentAdapterRun 生成器，
 * ⛔ 只读源断言）。
 *  · F2 病根：opencode 的 edit 首发是 tool_use（tool='edit'），completed 只发 file_edit——
 *    前端旧形 file_edit 永远自成新卡 ⇒ 每次编辑轮多一张没人认领的收口卡，在途那张 tool_use 卡
 *    被收口防御折成「这一轮在结果回来前就结束了。」的谎言。
 *  · F4 病根：旧配对按 command 字符串找最后一颗在途卡 ⇒ 同 command 并发（两把同参 bash）结果
 *    全灌进同一颗，另一颗永远悬着吃收口防御的谎言。
 *  · 修：AgentEvent 带 toolCallId（sidecar 的 callID 透传）＝按 id 配对；file_edit 命中在途卡＝
 *    回填收口（两张卡收一张）；缺席 id（mock/claude 臂）＝退回 command 配对旧形状（串行臂零回归）。
 *  · 测法：同 aiPanelDoneFace.test.ts 的桩链，host.run 事件流里推配对场景——
 *    证人＝终帧 content 里工具卡的颗数/result 归属（⛔ 快照整帧，只钉配对相关的字段）。
 * @vitest-environment node
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../src/lib/host/vscodeHost', () => ({ rpc: vi.fn(async () => undefined) }));

// AIPanel 导入链的模块级副作用一并隔掉（同 aiPanelDoneFace.test.ts——本尺只咬 agentAdapterRun）。
vi.mock('../../src/lib/host/desktop', () => ({
  bridgeStatus: vi.fn(async () => ({ agent: { rows: [] } })),
  bridgeChildrenOf: vi.fn(async () => []),
  desktopInvoke: vi.fn(async () => undefined),
  desktopAgentAbort: vi.fn(async () => false),
  desktopAgentRunState: vi.fn(async () => 'unknown'),
  bridgeAgentApproval: vi.fn(async () => ({ resolved: true })),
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
vi.mock('../../src/app/agentContext', () => ({
  collectAgentContext: vi.fn(async () => undefined),
  isContextInjectEnabled: () => true,
  setContextInjectEnabled: vi.fn(),
}));

// node 环境没有 window：手装一颗（getAgentHost 问 acquireVsCodeApi 在不在）。
class FakeWindow extends EventTarget {
  acquireVsCodeApi(): unknown { return {}; }
  // approvalClient 的应答回执帽用 window.setTimeout/clearTimeout（浏览器里天然有）；
  // node 手装窗要把这两颗补上，否则点在「仅这次」那一枪先在测试仪上炸。
  setTimeout = setTimeout;
  clearTimeout = clearTimeout;
  // R622 停闸（useAgentStop.track→supported）读 __TAURI__ 判壳内核可用——缺这颗＝整轮在
  // track 处静默收场（同 chatReviewFace 垫窗先例・R624 全量红实锤）。
  __TAURI__ = { core: { invoke: () => Promise.resolve(undefined) } };
}
(globalThis as { window?: unknown }).window = new FakeWindow();

import { agentAdapterRun } from '../../src/app/AIPanel';
import { installApprovalDock, installOcApprovalDock, replyInlineApproval } from '../../src/lib/host/approvalClient';
import { rpc } from '../../src/lib/host/vscodeHost';
import type { AgentEvent } from '../../src/lib/host/agentHost';
import type { ChatModelRunResult, ThreadUserMessage } from '@assistant-ui/react';

const rpcMock = vi.mocked(rpc);
const sidOf = (i: number): string => (rpcMock.mock.calls[i]?.[1] as { sessionId?: string } | undefined)?.sessionId ?? '';

function pushAgentEvent(e: AgentEvent): void {
  (globalThis as { window: EventTarget }).window.dispatchEvent(new MessageEvent('message', { data: { vvh: 'push', op: 'agent', event: e } }));
}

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

async function nextFrame(gen: AsyncGenerator<ChatModelRunResult, void>): Promise<ChatModelRunResult> {
  const r = await gen.next();
  if (r.done) throw new Error('生成器提前收场——等帧时 done');
  return r.value;
}

/** 收帧至终态（同 aiPanelDoneFace：done 落泊 wake 上会先补拍一帧 running 再 complete——两种序都收得拢）。 */
async function drainComplete(gen: AsyncGenerator<ChatModelRunResult, void>): Promise<ChatModelRunResult> {
  for (let i = 0; i < 8; i++) {
    const f = await nextFrame(gen);
    if (f.status?.type !== 'running') return f;
  }
  throw new Error('8 帧未到终态——生成器没有收口');
}

function startRun(): AsyncGenerator<ChatModelRunResult, void> {
  const msg = userMsg('hi');
  return agentAdapterRun({ messages: [msg], runConfig: {}, abortSignal: new AbortController().signal, context: {}, unstable_getMessage: () => msg });
}

/** 帧里挑出工具卡（窄化一步到位；配对断言只看这几格）。 */
function toolCards(f: ChatModelRunResult): Array<{ toolCallId: string; toolName: string; result?: unknown; isPreliminary?: boolean; isAwaitingApproval?: boolean; approvalId?: string }> {
  return (f.content ?? []).filter((p) => p.type === 'tool-call')
    .map((p) => p as { type: 'tool-call'; toolCallId: string; toolName: string; result?: unknown; isPreliminary?: boolean; isAwaitingApproval?: boolean; approvalId?: string })
    .map(({ toolCallId, toolName, result, isPreliminary, isAwaitingApproval, approvalId }) => ({ toolCallId, toolName, result, isPreliminary, isAwaitingApproval, approvalId }));
}

beforeEach(() => {
  rpcMock.mockClear();
});

describe('agentAdapterRun：F2/F4 工具卡配对（15 号档乙——file_edit 谎言收口卡＋同 command 串卡）', () => {
  it('① F2：file_edit 带 toolCallId＝回填在途 tool_use 卡（两张收一张）——toolName/args/result 都随收口换脸', async () => {
    const gen = startRun();
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'tool_use', tool: 'edit', command: 'src/a.v', toolCallId: 'cx' });
    await nextFrame(gen);
    pushAgentEvent({ sessionId: sid, type: 'file_edit', path: 'src/a.v', content: 'new text', old: 'old text', toolCallId: 'cx' });
    pushAgentEvent({ sessionId: sid, type: 'done', exitCode: 0 });
    const fin = await drainComplete(gen);
    const cards = toolCards(fin);
    expect(cards.length, '两张卡收一张（旧行为：file_edit 自成新卡＋在途卡吃收口防御的谎言＝两张）').toBe(1);
    expect(cards[0]?.toolCallId, '真源 id 保位（opencode 的 callID，⛔ 合成号）').toBe('cx');
    expect(cards[0]?.toolName, '回填换脸：在途 edit 卡变 file_edit 内容卡').toBe('file_edit');
    expect(cards[0]?.result).toEqual({ path: 'src/a.v', content: 'new text', old: 'old text' });
  });

  it('② F4：同 command 并发两把工具，结果按 toolCallId 各归各（旧行为：按 command 找最后一颗＝全灌同一颗，另一颗悬着）', async () => {
    const gen = startRun();
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'tool_use', tool: 'bash', command: 'make', toolCallId: 'ta' });
    await nextFrame(gen);
    pushAgentEvent({ sessionId: sid, type: 'tool_use', tool: 'bash', command: 'make', toolCallId: 'tb' });
    await nextFrame(gen);
    // b 先回来：只有 b 的卡收结果，a 照悬（同 command 旧配对在这就串卡）
    pushAgentEvent({ sessionId: sid, type: 'shell', command: 'make', stdout: 'B done', stderr: '', exitCode: 0, toolCallId: 'tb' });
    const mid = await nextFrame(gen);
    const midCards = toolCards(mid);
    expect(midCards.length).toBe(2);
    expect((midCards[0] as { result?: { stdout?: string } }).result?.stdout, 'a 还在途（结果未到＝不抢别人的）').toBeUndefined();
    expect((midCards[1] as { result?: { stdout?: string } }).result?.stdout, 'b 的结果进 b 的卡').toBe('B done');
    // a 后回来：各归各
    pushAgentEvent({ sessionId: sid, type: 'shell', command: 'make', stdout: 'A done', stderr: '', exitCode: 0, toolCallId: 'ta' });
    pushAgentEvent({ sessionId: sid, type: 'done', exitCode: 0 });
    const fin = await drainComplete(gen);
    const cards = toolCards(fin);
    expect(cards.length).toBe(2);
    expect((cards[0] as { result?: { stdout?: string } }).result?.stdout, 'a 的结果进 a 的卡（旧配对＝错进最后那颗）').toBe('A done');
    expect((cards[1] as { result?: { stdout?: string } }).result?.stdout).toBe('B done');
  });

  it('③ mock 旧形状零回归：无 id 的 shell 结果按 command 配对进在途卡（串行臂没有错配面）', async () => {
    const gen = startRun();
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'tool_use', tool: 'shell', command: 'ls' });
    await nextFrame(gen);
    pushAgentEvent({ sessionId: sid, type: 'shell', command: 'ls', stdout: 'a.v', stderr: '', exitCode: 0 });
    pushAgentEvent({ sessionId: sid, type: 'done', exitCode: 0 });
    const fin = await drainComplete(gen);
    const cards = toolCards(fin);
    expect(cards.length, 'command 配对照旧一张（拆成两张＝mock 臂回归）').toBe(1);
    expect((cards[0] as { result?: { stdout?: string } }).result?.stdout, '结果照旧灌进同 command 的在途卡').toBe('a.v');
  });

  it('⑤ 审批只标对应工具；已有结果仍待审批，成功应答后解除且结果不丢', async () => {
    installOcApprovalDock();
    const gen = startRun();
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'tool_use', tool: 'graph.read', command: 'graph.read', toolCallId: 'read' });
    await nextFrame(gen);
    pushAgentEvent({ sessionId: sid, type: 'shell', command: 'graph.read', stdout: 'ok', stderr: '', exitCode: 0, toolCallId: 'read' });
    pushAgentEvent({ sessionId: sid, type: 'tool_use', tool: 'verilog-visualizer_tools_call', command: 'circuits.editGraph → counter4/counter4_sandbox.djs', toolCallId: 'edit' });
    await nextFrame(gen);
    pushAgentEvent({ sessionId: sid, type: 'shell', command: 'circuits.editGraph → counter4/counter4_sandbox.djs', stdout: 'approval requested', stderr: '', exitCode: 1, toolCallId: 'edit' });
    await nextFrame(gen);
    pushAgentEvent({ sessionId: sid, type: 'approval', approvalId: 'approval-target', tool: 'circuits.editGraph', title: '修改电路图' });
    const waiting = toolCards(await nextFrame(gen));
    expect(waiting).toHaveLength(2);
    expect(waiting[0]?.isAwaitingApproval, '无关的已完成卡不能被全局误标').not.toBe(true);
    expect(waiting[1]).toMatchObject({ toolCallId: 'edit', isAwaitingApproval: true, approvalId: 'oc-approval-target', result: { stdout: 'approval requested' } });
    replyInlineApproval('oc-approval-target', 'once');
    // 54-1：command resolve 只算「已写进 stdin」；收卡要等 sidecar 的 approval-settled。
    pushAgentEvent({ sessionId: sid, type: 'approval-settled', approvalId: 'approval-target' } as unknown as AgentEvent);
    await Promise.resolve();
    await Promise.resolve();
    pushAgentEvent({ sessionId: sid, type: 'done', exitCode: 0 });
    const fin = await drainComplete(gen);
    expect(toolCards(fin)[1]).toMatchObject({ toolCallId: 'edit', isAwaitingApproval: false, result: { stdout: 'approval requested' } });
  });

  it('⑥ MCP op:approval 也标对应门面卡；宿主审批 id 原样结算，历史同名卡不误标', async () => {
    installApprovalDock();
    const gen = startRun();
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'tool_use', tool: 'verilog-visualizer_tools_call', command: 'circuits.editGraph → old.djs', toolCallId: 'old' });
    pushAgentEvent({ sessionId: sid, type: 'shell', command: 'circuits.editGraph → old.djs', stdout: 'old done', exitCode: 0, toolCallId: 'old' });
    await nextFrame(gen);
    pushAgentEvent({ sessionId: sid, type: 'tool_use', tool: 'verilog-visualizer_tools_call', command: 'circuits.undoEdit → counter4/counter4_sandbox.djs', toolCallId: 'undo' });
    pushAgentEvent({ sessionId: sid, type: 'shell', command: 'circuits.undoEdit → counter4/counter4_sandbox.djs', stdout: 'approval requested', exitCode: 1, toolCallId: 'undo' });
    await nextFrame(gen);
    (globalThis as { window: EventTarget }).window.dispatchEvent(new MessageEvent('message', { data: {
      vvh: 'push', op: 'approval', event: { approvalId: 'mcp-undo', tool: 'circuits.undoEdit' },
    } }));
    const waiting = toolCards(await nextFrame(gen));
    expect(waiting[0]?.isAwaitingApproval, '历史同名工具卡不能全局误标').not.toBe(true);
    expect(waiting[1]).toMatchObject({ toolCallId: 'undo', isAwaitingApproval: true, approvalId: 'mcp-undo', result: { stdout: 'approval requested' } });
    replyInlineApproval('mcp-undo', 'allow');
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    pushAgentEvent({ sessionId: sid, type: 'done', exitCode: 0 });
    const fin = await drainComplete(gen);
    expect(toolCards(fin)[1]).toMatchObject({ toolCallId: 'undo', isAwaitingApproval: false, approvalId: 'mcp-undo', result: { stdout: 'approval requested' } });
  });

  it('④ file_edit 无 id＝自成新卡（⛔ 回填别人的在途卡——mock 路径旧形状；没人认领的在途卡归收口防御）', async () => {
    const gen = startRun();
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'tool_use', tool: 'bash', command: 'x' });
    await nextFrame(gen);
    pushAgentEvent({ sessionId: sid, type: 'file_edit', path: 'b.v', content: 'new', old: 'old' });
    pushAgentEvent({ sessionId: sid, type: 'done', exitCode: 0 });
    const fin = await drainComplete(gen);
    const cards = toolCards(fin);
    expect(cards.length, 'file_edit 无 id＝新卡（⛔ 并进 bash 在途卡＝张冠李戴）').toBe(2);
    expect((cards[0] as { result?: { why?: string } }).result, '在途 bash 卡由收口防御折叠（不是被 file_edit 冒名收口）').toMatchObject({ why: '这一轮在结果回来前就结束了。', incomplete: true });
    expect(cards[1]?.toolName).toBe('file_edit');
    expect(cards[1]?.result).toEqual({ path: 'b.v', content: 'new', old: 'old' });
  });
});
