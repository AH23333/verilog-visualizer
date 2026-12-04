/**
 * F3（15 号档乙）尺：**backend error 渲染单通道**（行为级——真跑 agentAdapterRun 生成器）。
 *  · 病根：host.run 的 error 事件支旧行为＝onEvent 先调（⚠ 进流）**再 reject**——AIPanel 的
 *    `.catch` 与 ChatPanel 的 catch 各自把 reject 的同一句再推一遍 ⚠ ⇒ 同一句错误渲染两遍。
 *  · 修：error 与 done 同走 resolve 收口（错误的显示通道唯一＝事件流里那行 ⚠）；
 *    rpc 级失败（rpc('agentRun') 自身 reject——事件从没进过流）保持 reject，那条路的
 *    `.catch` 推 ⚠ 是它自己的单通道另一半。
 *  · 测法：同 aiPanelDoneFace.test.ts 的桩链——证人＝终帧 content 里 ⚠ 行**恰一行**（双渲染＝两行当场红）。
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
}));
// R667te：t 的桩必须做插值——catch 脸已改走 t('AI 助手遇到错误：{msg}', { msg })，只回键名会把 {msg} 当成品。
vi.mock('../../src/i18n', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    key.replace(/\{(\w+)\}/g, (m: string, k: string) => (vars && k in vars ? String(vars[k]) : m)),
}));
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
  // R622 停闸（useAgentStop.track→supported）读 __TAURI__ 判壳内核可用——本族演壳内宿主，
  // 垫上（同 chatReviewFace 先例：⛔ 为测试便利改产品判据）。缺这颗＝整轮提前静默收场。
  __TAURI__ = { core: { invoke: () => Promise.resolve(undefined) } };
}
(globalThis as { window?: unknown }).window = new FakeWindow();

import { agentAdapterRun } from '../../src/app/AIPanel';
import { rpc } from '../../src/lib/host/vscodeHost';
import type { ChatModelRunResult, ThreadUserMessage } from '@assistant-ui/react';

const rpcMock = vi.mocked(rpc);
const sidOf = (i: number): string => (rpcMock.mock.calls[i]?.[1] as { sessionId?: string } | undefined)?.sessionId ?? '';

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

/** 终帧 content 里数 ⚠ 行（双渲染的证人位——恰 N 行）。 */
function warnLines(f: ChatModelRunResult): string[] {
  return (f.content ?? []).filter((p) => p.type === 'text' && p.text.startsWith('⚠')).map((p) => (p as { type: 'text'; text: string }).text);
}

beforeEach(() => {
  rpcMock.mockClear();
});

describe('agentAdapterRun：F3 错误单通道（15 号档乙——同一句 error 双渲染）', () => {
  it('① error 事件＝终帧恰一行 ⚠（事件流是它唯一的显示通道）——旧行为：onEvent 进流一次＋reject 后 .catch 再推一次＝两行', async () => {
    const gen = startRun();
    await nextFrame(gen);
    (globalThis as { window: EventTarget }).window.dispatchEvent(new MessageEvent('message', {
      data: { vvh: 'push', op: 'agent', event: { sessionId: sidOf(0), type: 'error', message: 'opencode server 退出（code 1）：MODULE_NOT_FOUND' } },
    }));
    const fin = await drainComplete(gen);
    expect(fin.status?.type, 'error 轮照 complete 收口（事件已进流，⛔ reject 翻失败态）').toBe('complete');
    expect(warnLines(fin), '恰一行（双渲染＝两行当场红）').toEqual(['⚠ opencode server 退出（code 1）：MODULE_NOT_FOUND\n']);
  });

  it('② rpc 级失败（agentRun 通道自身 reject——事件从没进过流）＝.catch 那行是它自己的单通道，照旧恰一行', async () => {
    rpcMock.mockRejectedValueOnce(new Error('agentRun 通道炸了'));
    const gen = startRun();
    const fin = await drainComplete(gen);
    expect(fin.status?.type).toBe('complete');
    expect(warnLines(fin), '恰一行（rpc 失败没有事件可进流——catch 是它唯一的显示通道，⛔ 也吞）').toEqual(['⚠ AI 助手遇到错误：agentRun 通道炸了']);
  });

  it('③ error 事件后流里先前已落的正文照在（⛔ 双渲染修法顺手吞了正文）', async () => {
    const gen = startRun();
    await nextFrame(gen);
    const sid = sidOf(0);
    (globalThis as { window: EventTarget }).window.dispatchEvent(new MessageEvent('message', {
      data: { vvh: 'push', op: 'agent', event: { sessionId: sid, type: 'text', text: '先答了一半' } },
    }));
    await nextFrame(gen);
    (globalThis as { window: EventTarget }).window.dispatchEvent(new MessageEvent('message', {
      data: { vvh: 'push', op: 'agent', event: { sessionId: sid, type: 'error', message: 'provider 断连' } },
    }));
    const fin = await drainComplete(gen);
    expect(fin.content?.[0], '正文保位').toEqual({ type: 'text', text: '先答了一半' });
    expect(warnLines(fin)).toEqual(['⚠ provider 断连\n']);
  });
});
