/**
 * R1（15 号档乙）尺：**result 帧错误轮不再折成零文案 done**——错误文案（后端原话）经
 * done 事件进流渲染 ⚠ 失败脸（行为级——真跑 agentAdapterRun 生成器，⛔ 只读源断言）。
 *  · 病根：agent.rs 翻译层旧形只取 is_error/usage/cost——result 帧的错误文案、subtype 全丢
 *    ＋前端 done 不渲染 ⇒ 额度尽/断网的轮安静结束零反馈（失败长得像正常结束）。
 *  · 修：翻译层 done 事件带 subtype＋message（is_error 时；成功轮文案⛔ 再带＝assistant 块已流过）；
 *    前端 done 按 exitCode!=0＋message 渲染 ⚠（文案缺席＝⛔ 编一句冒充后端）。
 *  · 测法：同 aiPanelAbortRace.test.ts 的桩链，host.run 收尾时推 done 事件——
 *    证人＝终帧 content 里的 ⚠ 行（成功轮零 ⚠＝⛔ 把正常轮也画成失败脸）。
 * @vitest-environment node
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../src/lib/host/vscodeHost', () => ({ rpc: vi.fn(async () => undefined) }));

// AIPanel 导入链的模块级副作用一并隔掉（同 aiPanelAbortRace.test.ts——本尺只咬 agentAdapterRun）。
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
class FakeWindow extends EventTarget {
  acquireVsCodeApi(): unknown { return {}; }
  // R622 停闸（useAgentStop.track→supported）读 __TAURI__ 判壳内核可用——本族演壳内宿主，
  // 垫上（同 chatReviewFace 先例：⛔ 为测试便利改产品判据）。缺这颗＝整轮提前静默收场。
  __TAURI__ = { core: { invoke: () => Promise.resolve(undefined) } };
}
(globalThis as { window?: unknown }).window = new FakeWindow();

import { agentAdapterRun } from '../../src/app/AIPanel';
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

/** 收帧至终态（同 aiPanelAbortRace：done 落泊 wake 上会先补拍一帧 running 再 complete——两种序都收得拢）。 */
async function drainComplete(gen: AsyncGenerator<ChatModelRunResult, void>): Promise<ChatModelRunResult> {
  for (let i = 0; i < 8; i++) {
    const f = await nextFrame(gen);
    if (f.status?.type !== 'running') return f;
  }
  throw new Error('8 帧未到终态——生成器没有收口');
}

beforeEach(() => {
  rpcMock.mockClear();
  collectMock.mockReset().mockResolvedValue(undefined);
  enabledMock.mockReset().mockReturnValue(true);
});

describe('agentAdapterRun：R1 done 失败脸（15 号档乙——错误轮零文案＝失败装正常结束）', () => {
  it('① 错误轮（exitCode 1＋message）＝终帧带 ⚠ 后端原话——额度尽/断网不再安静收场', async () => {
    const gen = agentAdapterRun({ messages: [userMsg('hi')], runConfig: {}, abortSignal: new AbortController().signal, context: {}, unstable_getMessage: () => userMsg('hi') });
    await nextFrame(gen);
    pushAgentEvent({ sessionId: sidOf(0), type: 'done', exitCode: 1, message: 'API Error: Your credit balance is too low. Add funds to continue.' });
    const fin = await drainComplete(gen);
    expect(fin.status?.type).toBe('incomplete');
    expect(fin.content?.[0]).toEqual({ type: 'text', text: '⚠ API Error: Your credit balance is too low. Add funds to continue.\n' });
  });

  it('② 成功轮（exitCode 0）零 ⚠——⛔ 把正常轮也画成失败脸', async () => {
    const gen = agentAdapterRun({ messages: [userMsg('hi')], runConfig: {}, abortSignal: new AbortController().signal, context: {}, unstable_getMessage: () => userMsg('hi') });
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'text', text: 'hello' });
    pushAgentEvent({ sessionId: sid, type: 'done', exitCode: 0 });
    const fin = await drainComplete(gen);
    expect(fin.status?.type).toBe('complete');
    expect(fin.content, '成功轮只留正文——done 零渲染零 ⚠').toEqual([{ type: 'text', text: 'hello' }]);
  });

  it('③ 错误轮零文案＝通用失败句＋incomplete（56-1：没有错误原文不等于没有错误）', async () => {
    const gen = agentAdapterRun({ messages: [userMsg('hi')], runConfig: {}, abortSignal: new AbortController().signal, context: {}, unstable_getMessage: () => userMsg('hi') });
    await nextFrame(gen);
    pushAgentEvent({ sessionId: sidOf(0), type: 'done', exitCode: 1 });
    const fin = await drainComplete(gen);
    expect(fin.status).toMatchObject({ type: 'incomplete', reason: 'error' });
    expect(fin.content?.[0], '无原文时用通用失败句，保留退出码').toMatchObject({ type: 'text', text: '⚠ 这轮执行失败（退出码 {code}），没有错误详情。\n' });
  });
});
