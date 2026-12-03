/**
 * R512 闸（15 号档甲·AIPanel 杂项族 F5-F9）：
 *  F5 合成 toolCallId 窗种随机——旧形模块级计数器 tc1..tcN 重开窗重新发号＝跨重启撞号
 *     （现无症状：配对只查本消息内；启用全局索引即串卡）。行为级：真跑 agentAdapterRun。
 *  F6 停止回执三态归一 desktopAgentAbort——旧形 desktopInvoke().then(()=>true) 桥缺席时
 *     静默 resolve undefined→恒报 killed，「回执非真杀」诊断线整段打穿。行为级＋源码钉。
 *  F7 模型框 blur 无变化也发 configure＋status＝纯噪声（Enter 路 R497 已收敛，blur 路没收）。
 *     组件面（node 无 DOM）——源码钉（aiPanelPolish 手法）。
 *  F8 file_edit 内容卡展开无体量帽——5MB 级全文进 300px 窄栏 pre-wrap＝整面板卡死；
 *     同 DiffReviewCard 的 200KB 帽＋诚实截断句。源码钉。
 *  F9 审批指路线永久残留——应答后无人回收，重开窗满屏过期指路。行为级（结算翻脸／停止按拒
 *     翻转／退订）＋approvalClient 接线源码钉（settle.ok 广播＋lastResponse 捕获）。
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../../src/lib/host/vscodeHost', () => ({ rpc: vi.fn(async () => undefined) }));

// AIPanel 导入链的模块级副作用一并隔掉（同 aiPanelAbortRace.test.ts）——本尺只咬 agentAdapterRun。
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
  aiThreadStorage: { scopeId: 'default', getSessionBinding: vi.fn(async () => ({ localThreadId: 'default', sessionMode: 'latest' })), bindOcSession: vi.fn(async () => true) },
  subscribeAiThreadReset: () => () => {},
  subscribeAiThreadPersistWarn: () => () => {},
  subscribeAiThreads: () => () => {},
}));
vi.mock('../../src/app/ideBus', () => ({ requestIdeOpen: vi.fn() }));
vi.mock('../../src/hooks/useTransientNote', () => ({
  useTransientNote: () => ({ note: null, flashNote: () => {}, holdNote: () => {} }),
}));
// F9：审批结算广播的可控桩——订阅数可读（退订闸）、结算可手动发（settle.ok 那拍的替身）。
const approvalMock = vi.hoisted(() => {
  const subs = new Set<(info: { approvalId: string; response: string }) => void>();
  return {
    subs,
    settledSubCount: (): number => subs.size,
    fireSettled: (info: { approvalId: string; response: string }): void => { for (const s of subs) s(info); },
  };
});
vi.mock('../../src/lib/host/approvalClient', () => ({
  claimApprovalSurface: vi.fn(),
  getInlineApprovalSnapshot: () => [],
  subscribeInlineApprovals: () => () => {},
  onApprovalSettled: (cb: (info: { approvalId: string; response: string }) => void): (() => void) => {
    approvalMock.subs.add(cb);
    return () => { approvalMock.subs.delete(cb); };
  },
  approvalResponseLabel: (value: string) => value,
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
import { aiThreadStorage } from '../../src/app/threadStore';
import { rpc } from '../../src/lib/host/vscodeHost';
import { desktopAgentAbort, desktopInvoke } from '../../src/lib/host/desktop';
import type { AgentEvent } from '../../src/lib/host/agentHost';
import type { ChatModelRunResult, ThreadUserMessage } from '@assistant-ui/react';

const rpcMock = vi.mocked(rpc);
const bindingMock = vi.mocked(aiThreadStorage.getSessionBinding);
const bindMock = vi.mocked(aiThreadStorage.bindOcSession);
const abortMock = vi.mocked(desktopAgentAbort);
const invokeMock = vi.mocked(desktopInvoke);
const sidOf = (i: number): string => (rpcMock.mock.calls[i]?.[1] as { sessionId?: string } | undefined)?.sessionId ?? '';

function pushAgentEvent(e: AgentEvent): void {
  (globalThis as { window: EventTarget }).window.dispatchEvent(new MessageEvent('message', { data: { vvh: 'push', op: 'agent', event: e } }));
}

function userMsg(text: string, quote?: { text: string; messageId: string }): ThreadUserMessage {
  return {
    id: `m-${text}`,
    createdAt: new Date(0),
    role: 'user',
    content: [{ type: 'text', text }],
    attachments: [],
    metadata: { custom: quote ? { quote } : {} },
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

function startRun(signal: AbortSignal): AsyncGenerator<ChatModelRunResult, void> {
  const msg = userMsg('hi');
  return agentAdapterRun({ messages: [msg], runConfig: {}, abortSignal: signal, context: {}, unstable_getMessage: () => msg });
}

/** 帧里挑出文本块的文本（窄化一步到位；指路线断言只看文字）。 */
function textParts(f: ChatModelRunResult): string[] {
  return (f.content ?? []).filter((p) => p.type === 'text')
    .map((p) => p as { type: 'text'; text: string })
    .map(({ text }) => text);
}

/** 帧里挑出工具卡的合成 id（F5 形状断言面）。 */
function toolCallIds(f: ChatModelRunResult): string[] {
  return (f.content ?? []).filter((p) => p.type === 'tool-call')
    .map((p) => p as { type: 'tool-call'; toolCallId: string })
    .map(({ toolCallId }) => toolCallId);
}

beforeEach(() => {
  rpcMock.mockClear();
  bindingMock.mockReset().mockResolvedValue({ localThreadId: 'default', sessionMode: 'latest' });
  bindMock.mockReset().mockResolvedValue(true);
  abortMock.mockClear();
  invokeMock.mockClear();
  approvalMock.subs.clear();
  collectMock.mockReset().mockResolvedValue(undefined);
  enabledMock.mockReset().mockReturnValue(true);
});

describe('agentAdapterRun：本地会话与模型会话绑定', () => {
  it('① resume 绑定原样交给 agentRun（前端轮次 id 与模型会话 id 不混用）', async () => {
    bindingMock.mockResolvedValueOnce({ localThreadId: 'default', sessionMode: 'resume', ocSessionId: 'ses-a' });
    const gen = startRun(new AbortController().signal);
    await nextFrame(gen);
    expect(rpcMock).toHaveBeenCalledWith('agentRun', expect.objectContaining({
      localThreadId: 'default', sessionMode: 'resume', ocSessionId: 'ses-a',
    }));
    pushAgentEvent({ sessionId: sidOf(0), type: 'done', exitCode: 0 });
    await drainComplete(gen);
  });

  it('② 旧档没有绑定＝按 latest 续，⛔ 硬造新模型会话', async () => {
    bindingMock.mockResolvedValueOnce(null);
    const gen = startRun(new AbortController().signal);
    await nextFrame(gen);
    const payload = rpcMock.mock.calls[0]?.[1] as { sessionMode?: string; ocSessionId?: string };
    expect(payload.sessionMode).toBe('latest');
    expect(payload.ocSessionId).toBeUndefined();
    pushAgentEvent({ sessionId: sidOf(0), type: 'done', exitCode: 0 });
    await drainComplete(gen);
  });

  it('③ 当前轮次 session-bound＝把模型会话 id 持久化回本地线程', async () => {
    const expected = { localThreadId: 'default', sessionMode: 'new' as const };
    bindingMock.mockResolvedValueOnce(expected);
    const gen = startRun(new AbortController().signal);
    await nextFrame(gen);
    pushAgentEvent({ sessionId: sidOf(0), type: 'session-bound', localThreadId: 'default', ocSessionId: 'ses-new' });
    await vi.waitFor(() => expect(bindMock).toHaveBeenCalledWith('default', expected, 'ses-new'));
    pushAgentEvent({ sessionId: sidOf(0), type: 'done', exitCode: 0 });
    await drainComplete(gen);
  });

  it('④ 别轮次或别线程的 session-bound＝不冒领（同线程旧轮次也拒）', async () => {
    const gen = startRun(new AbortController().signal);
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: 'stale-run', type: 'session-bound', localThreadId: 'default', ocSessionId: 'ses-stale' });
    pushAgentEvent({ sessionId: sid, type: 'session-bound', localThreadId: 'thread-b', ocSessionId: 'ses-other' });
    await Promise.resolve();
    expect(bindMock).not.toHaveBeenCalled();
    pushAgentEvent({ sessionId: sid, type: 'done', exitCode: 0 });
    await drainComplete(gen);
  });

  it('⑤ 引用块随最后一条用户消息进入 agent prompt——⛔ 只显示预览却不传给模型', async () => {
    const msg = userMsg('解释这一句', { text: 'always @(posedge clk);', messageId: 'answer-1' });
    const gen = agentAdapterRun({ messages: [msg], runConfig: {}, abortSignal: new AbortController().signal, context: {}, unstable_getMessage: () => msg });
    await nextFrame(gen);
    expect(rpcMock).toHaveBeenCalledWith('agentRun', expect.objectContaining({
      prompt: '引用内容：\nalways @(posedge clk);\n\n解释这一句',
    }));
    pushAgentEvent({ sessionId: sidOf(0), type: 'done', exitCode: 0 });
    await drainComplete(gen);
  });
});

// ── F5：合成 toolCallId 窗种随机（行为级） ──────────────────────────────────────────────

describe('agentAdapterRun：F5 合成 toolCallId（15 号档甲——模块级计数器跨重启撞号）', () => {
  it('① tool_use 无 id＝tc+UUID（crypto.randomUUID 真源）——⛔ 旧形 tc1/tc2… 序列号回潮', async () => {
    const gen = startRun(new AbortController().signal);
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'tool_use', tool: 'shell', command: 'ls' });
    const f = await nextFrame(gen);
    const [id] = toolCallIds(f);
    expect(id, '合成 id＝tc 前缀＋UUID（窗种随机——重开窗灌回历史也不撞号）').toMatch(/^tc[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    pushAgentEvent({ sessionId: sid, type: 'done', exitCode: 0 });
    await drainComplete(gen);
  });

  it('② shell 无 id 且无配对＝自成完成卡，合成 id 同为 tc+UUID（三个合成站同源）', async () => {
    const gen = startRun(new AbortController().signal);
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'shell', command: 'pwd', stdout: '/tmp', exitCode: 0 });
    const f = await nextFrame(gen);
    const [id] = toolCallIds(f);
    expect(id, 'shell 臂合成 id 同为 tc+UUID').toMatch(/^tc[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    pushAgentEvent({ sessionId: sid, type: 'done', exitCode: 0 });
    await drainComplete(gen);
  });

  it('③ file_edit 无 id＝完成卡，合成 id 同为 tc+UUID', async () => {
    const gen = startRun(new AbortController().signal);
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'file_edit', path: 'a.v', content: 'x', old: 'y' });
    const f = await nextFrame(gen);
    const [id] = toolCallIds(f);
    expect(id, 'file_edit 臂合成 id 同为 tc+UUID').toMatch(/^tc[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    pushAgentEvent({ sessionId: sid, type: 'done', exitCode: 0 });
    await drainComplete(gen);
  });

  it('④ randomUUID 不可用（非安全上下文）＝时间戳+随机兜底（crashRecovery.ts 同款）——⛔ 裸抛', async () => {
    const spy = vi.spyOn(crypto, 'randomUUID').mockImplementation(() => { throw new Error('no randomUUID'); });
    try {
      const gen = startRun(new AbortController().signal);
      await nextFrame(gen);
      const sid = sidOf(0);
      pushAgentEvent({ sessionId: sid, type: 'tool_use', tool: 'shell', command: 'ls' });
      const f = await nextFrame(gen);
      const [id] = toolCallIds(f);
      expect(id, '兜底形＝tc+base36 时间戳+随机（单连字符——与 UUID 四连字符分得开）').toMatch(/^tc[0-9a-z]+-[0-9a-z]+$/);
      pushAgentEvent({ sessionId: sid, type: 'done', exitCode: 0 });
      await drainComplete(gen);
    } finally {
      spy.mockRestore();
    }
  });
});

// ── F6：停止回执三态归一（行为级） ──────────────────────────────────────────────────────

describe('agentAdapterRun：F6 停止回执（15 号档甲——桥缺席恒报 killed 把诊断线打穿）', () => {
  it('① 停止＝desktopAgentAbort 发一颗（真源）；desktopInvoke 不再当回执通道（静默 undefined 那条路退役）', async () => {
    const ctrl = new AbortController();
    const gen = startRun(ctrl.signal);
    await nextFrame(gen);
    ctrl.abort();
    const r = await gen.next();
    expect(r.done, 'aborted 轮收场（cancelled 脸归 runtime 画）').toBe(true);
    expect(abortMock, '回执走 desktopAgentAbort（一发——??= 幂等）').toHaveBeenCalledTimes(1);
    expect(invokeMock, '⛔ 旧形 desktopInvoke(…).then(()=>true) 回潮＝桥缺席恒报 killed').not.toHaveBeenCalled();
  });

  it('② 回执 false（桥缺席/调用失败）＝「回执非真杀」诊断线照发（no-channel）——旧形这条永远不响', async () => {
    abortMock.mockResolvedValueOnce(false);
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});
    try {
      const ctrl = new AbortController();
      const gen = startRun(ctrl.signal);
      await nextFrame(gen);
      ctrl.abort();
      await gen.next();
      expect(debugSpy, '回执非真杀＝诊断照发（屏上无谎，诊断也不编）').toHaveBeenCalledWith('[ai] agent_oc_abort 回执非真杀：', 'no-channel');
    } finally {
      debugSpy.mockRestore();
    }
  });

  it('③ 回执 true＝killed 静默（诊断线只在非真杀时响）', async () => {
    abortMock.mockResolvedValueOnce(true);
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});
    try {
      const ctrl = new AbortController();
      const gen = startRun(ctrl.signal);
      await nextFrame(gen);
      ctrl.abort();
      await gen.next();
      expect(debugSpy, '真杀成＝不响').not.toHaveBeenCalled();
    } finally {
      debugSpy.mockRestore();
    }
  });
});

// ── F9：审批指路线回收（行为级） ────────────────────────────────────────────────────────

describe('agentAdapterRun：F9 审批指路线回收（15 号档甲——应答后无人回收，重开窗满屏过期指路）', () => {
  it('① 审批问询＝流内指路线；结算（settle.ok 那拍）＝原位翻已应答脸（翻脸不是追加）', async () => {
    const gen = startRun(new AbortController().signal);
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'approval', approvalId: 'perm-1', title: '写 main.v', tool: 'edit' });
    const f2 = await nextFrame(gen);
    expect(textParts(f2), '指路线照旧（applyAgentEvent approval 臂零回归；t 恒等 mock——占位符原样）').toEqual([expect.stringContaining('等待审批：')]);
    approvalMock.fireSettled({ approvalId: 'oc-perm-1', response: 'allow' });
    const f3 = await nextFrame(gen);
    expect(textParts(f3), '已应答脸（原位翻——同落位单块）').toEqual([expect.stringContaining('审批已应答：')]);
    expect(textParts(f3)[0], '⛔ 指路线残留（翻脸＝替换不是追加）').not.toContain('等待审批');
    pushAgentEvent({ sessionId: sid, type: 'done', exitCode: 0 });
    await drainComplete(gen);
  });

  it('② 轮次收口＝结算订阅退订（迟到结算不翻已存档的指路线）', async () => {
    const gen = startRun(new AbortController().signal);
    await nextFrame(gen);
    const sid = sidOf(0);
    expect(approvalMock.settledSubCount(), '轮次在飞＝订阅在册').toBe(1);
    pushAgentEvent({ sessionId: sid, type: 'approval', approvalId: 'perm-1', title: '写 main.v' });
    await nextFrame(gen);
    pushAgentEvent({ sessionId: sid, type: 'done', exitCode: 0 });
    await drainComplete(gen);
    expect(approvalMock.settledSubCount(), '收口即退订（⛔ 订阅泄漏跨轮残留）').toBe(0);
  });

  it('③ 停止且真杀成（killed）＝未答指路线就地翻「按拒绝处理」（后端 PENDING deny 真源——共享引用改写照得见）', async () => {
    abortMock.mockResolvedValueOnce(true);
    const ctrl = new AbortController();
    const gen = startRun(ctrl.signal);
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'approval', approvalId: 'perm-1', title: '写 main.v', tool: 'edit' });
    const f2 = await nextFrame(gen);
    ctrl.abort();
    await gen.next();
    const texts = textParts(f2);
    expect(texts[0], '已交付那帧的元素对象被就地翻脸（aborted 后 ⛔ 再 yield）').toContain('审批未应答——停止时按拒绝处理');
    expect(texts[0]).not.toContain('等待审批');
  });

  it('④ 停止没杀成（no-channel）＝指路线照旧「等待审批」（桥侧等超时自拒——⛔ 谎称已按拒结算）', async () => {
    abortMock.mockResolvedValueOnce(false);
    const ctrl = new AbortController();
    const gen = startRun(ctrl.signal);
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'approval', approvalId: 'perm-1', title: '写 main.v', tool: 'edit' });
    const f2 = await nextFrame(gen);
    ctrl.abort();
    await gen.next();
    const texts = textParts(f2);
    expect(texts[0], '没杀成＝审批还在等——指路线不翻').toContain('等待审批：');
    expect(texts[0]).not.toContain('按拒绝处理');
  });

  it('⑤ 结算后再停止＝已应答脸不被「按拒绝处理」覆盖（结算即销账——Map.delete）', async () => {
    abortMock.mockResolvedValueOnce(true);
    const ctrl = new AbortController();
    const gen = startRun(ctrl.signal);
    await nextFrame(gen);
    const sid = sidOf(0);
    pushAgentEvent({ sessionId: sid, type: 'approval', approvalId: 'perm-1', title: '写 main.v', tool: 'edit' });
    await nextFrame(gen);
    approvalMock.fireSettled({ approvalId: 'oc-perm-1', response: 'deny' });
    const f3 = await nextFrame(gen);
    ctrl.abort();
    await gen.next();
    const texts = textParts(f3);
    expect(texts[0], '已应答脸保持（结算销账后停止翻转不碰它）').toContain('审批已应答：');
    expect(texts[0]).not.toContain('按拒绝处理');
  });
});

// ── F6/F7/F8/F9 接线源码钉（组件面 node 无 DOM——aiPanelPolish 手法） ────────────────────

describe('R512 接线源码钉（F6 回执真源／F7 blur dirty-check／F8 渲染帽／F9 广播接线）', () => {
  const REPO = join(__dirname, '..', '..');
  const read = (p: string): string => {
    const f = join(REPO, p);
    expect(existsSync(f), `文件缺席：${p}`).toBe(true);
    return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  };
  const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  const ai = read('src/app/AIPanel.tsx');
  const aiCode = stripComments(ai);
  const dsk = read('src/lib/host/desktop.ts');
  const dskCode = stripComments(dsk);
  const ap = read('src/lib/host/approvalClient.ts');
  const apCode = stripComments(ap);
  const en = read('src/i18n/en.ts');

  it('F6④ desktopAgentAbort：通道缺席＝false／失败＝false／成功＝true（三态归一）＋__TAURI__ 只许这颗主人摸', () => {
    const fnStart = dskCode.indexOf('export async function desktopAgentAbort');
    expect(fnStart, 'desktopAgentAbort 在册').toBeGreaterThanOrEqual(0);
    const fn = dskCode.slice(fnStart, fnStart + 500);   // 函数体切片钉——⛔ 全文件正则（别处 catch { return false; } 顶缸＝MUT-F6C 假绿实锤）
    expect(fn).toContain("if (typeof invoke !== 'function') return false;");
    expect(fn, 'invoke 面不在＝false（⛔ 旧形静默 undefined→then 恒真）').toContain("if (typeof invoke !== 'function') return false;");
    expect(fn, '调用失败＝false（catch 归一）').toMatch(/catch\s*\{\s*return false;\s*\}/);
    expect(fn, '真命令名＋当前轮次身份（agent_oc_abort）').toContain("await invoke('agent_oc_abort', { sessionId });");
  });

  it('F6⑤ AIPanel 消费面：把当前 sessionId 交给停止桥；旧形 desktopInvoke 回执路退役', () => {
    expect(aiCode).toContain('abortRef.p ??= desktopAgentAbort(agentSessionId(abortSignal));');
    expect(aiCode, '⛔ 旧形回执穿谎回潮（桥缺席恒报 killed）').not.toContain("desktopInvoke('agent_oc_abort')");
  });

  it('换后端继承该后端自己的内存配置——⛔ 把别后端权限档带过去', () => {
    const start = aiCode.indexOf('const switchBackend = async');
    const fn = aiCode.slice(start, aiCode.indexOf('const applyModel', start));
    expect(fn).toContain('configure(id as AgentBackend, {});');
    expect(fn).not.toContain('permissionMode: null');
  });

  it('F7 模型框 blur＝无变化不发 configure（dirty-check 对 status 真值；失败重试不伤——agent.model 没动）', () => {
    expect(aiCode).toContain("if (modelDraft.trim() !== (agent?.model ?? '')) void applyModel();");
  });

  it('F8 内容卡展开体量帽：200KB 常量＋overCap 分支＋诚实截断句（⛔ 静默截＝假全文）', () => {
    const card = stripComments(read('src/app/AgentToolCard.tsx'));
    expect(card, '帽值＝DiffReviewCard 同值').toContain('const EXPAND_RENDER_CAP = 200000;');
    expect(card).toContain('const overCap = expanded && detail.length > EXPAND_RENDER_CAP;');
    expect(card).toContain("t('──内容超过 200KB：全文 {n} 字，以下只显示前 {m} 字（防止卡顿）。'");
  });

  it('F9⑥ approvalClient 接线：settle.ok 广播应答落地那拍，id/value 来自内联回执实参', () => {
    expect(apCode).toContain('export function onApprovalSettled(');
    expect(apCode).toContain('notifyApprovalSettled({ approvalId: id, response: value });');
    expect(apCode).toContain('export function replyInlineApproval(id: string, value: string): void');
  });

  it('F9⑦ AIPanel 接线：订阅＋指路线按 oc- 命名空间入账＋两处退订（abort 支与收口支各一）', () => {
    expect(aiCode).toContain('const offApprovalSettled = onApprovalSettled(');
    expect(aiCode).toContain("const approvalId = 'oc-' + e.approvalId;");
    expect(aiCode).toContain('approvalLines.set(approvalId, { index: parts.length - 1, title: e.title ?? e.tool ?? \'\', approvalId });');
    expect((aiCode.match(/offApprovalSettled\(\);/g) ?? []).length, '退订两处＝每条收场路都摘订阅').toBe(2);
  });

  it('模型会话绑定：只认当前轮次＋当前本地线程；回滚在途禁用会话切换', () => {
    expect(aiCode).toContain('e.sessionId === agentSessionId(abortSignal) && e.localThreadId === localThreadId && e.ocSessionId');
    expect(aiCode).toContain('<CheckpointDock runtime={runtime} onBusyChange={setCheckpointBusy} blocked={branchBusy} />');
    expect(aiCode).toContain('busy={mutationBusy}');
    expect(aiCode).toContain("t('回滚完成前暂不能切换会话')");
    expect(aiCode).toContain("t('编辑或重新生成完成前暂不能切换会话')");
    expect(en).toContain("'回滚完成前暂不能切换会话':");
    expect(en).toContain("'编辑或重新生成完成前暂不能切换会话':");
  });

  it('会话切换：稳定 history adapter＋新建/切换接线；运行中、未确认停止与待审批都禁用', () => {
    expect(aiCode).toContain('adapters: { history: aiThreadStorage }');
    expect(aiCode).toContain('aiThreadStorage.listThreads()');
    expect(aiCode).toContain('aiThreadStorage.createThread()');
    expect(aiCode).toContain('aiThreadStorage.activateThread(id)');
    expect(aiCode).toContain('agentStop.controller.reset()');
    expect(aiCode).toContain("t('会话切换失败：{msg}'");
    expect(aiCode).toContain("t('新会话创建失败：{msg}'");
    expect(aiCode).toContain("t('读取会话列表失败：{msg}'");
    expect(en).toContain("'会话切换失败：{msg}':");
    expect(en).toContain("'新会话创建失败：{msg}':");
    expect(en).toContain("'读取会话列表失败：{msg}':");
    expect(aiCode).toContain('data-workbench-ai-thread-switcher');
    expect(aiCode).toContain('data-workbench-ai-thread-select');
    expect(aiCode).toContain('data-workbench-ai-thread-new');
    expect(aiCode).toContain('useAuiState((s) => s.thread.isRunning)');
    expect(aiCode).toContain('useSyncExternalStore(subscribeInlineApprovals, getInlineApprovalSnapshot, getInlineApprovalSnapshot)');
    expect(aiCode).toContain('const blocked = running || !canSend || approvals.length > 0 || busy || list.threads.length === 0;');
  });

  it('会话改名与搜索：标题/正文结果可选中，改名表单用 Enter/Escape，弹层在 portal 包装内定位', () => {
    expect(aiCode).toContain('aiThreadStorage.renameThread(id, title)');
    expect(aiCode).toContain('aiThreadStorage.searchThreads(query)');
    expect(aiCode).toContain('data-workbench-ai-thread-search=""');
    expect(aiCode).toContain('data-workbench-ai-thread-rename=""');
    expect(aiCode).toContain('data-workbench-ai-thread-search-input=""');
    expect(aiCode).toContain('data-workbench-ai-thread-result=""');
    expect(aiCode).toContain('data-workbench-ai-thread-rename-input=""');
    expect(aiCode).toContain("aria-label={t('搜索会话标题或消息')}");
    expect(aiCode).toContain("t('没有匹配的会话')");
    expect(aiCode).toContain("t('重命名会话')");
    expect(aiCode).toContain("onSubmit={(e) => { e.preventDefault(); void submitRename(); }}");
    expect(aiCode).toContain("if (event.key !== 'Escape' || busy) return;");
    // R622 随动：setPanel(null) 换代 closePanel()（收口统一封装＝面板关＋表单复位一颗不落）。
    expect(aiCode).toContain("onClick={() => { onSelect(meta.id); closePanel(); }}");
    expect(aiCode).toContain("position: 'relative', width: 280, maxWidth: 'calc(100vw - 24px)'");
    for (const key of ['搜索会话', '搜索会话标题或消息', '没有匹配的会话', '重命名会话', '会话重命名失败：工程根尚未就绪。', '会话已重命名为 {title}。']) {
      expect(en.includes(`'${key}':`), `en.ts 在册：${key}`).toBe(true);
    }
  });

  it('i18n：R512 三新键在册（翻脸两句＋超帽截断句——无孤儿无缺项）', () => {
    for (const k of ['审批已应答：{title}（{response}）。', '审批未应答——停止时按拒绝处理（{title}）。', '──内容超过 200KB：全文 {n} 字，以下只显示前 {m} 字（防止卡顿）。']) {
      expect(en.includes(`'${k}':`), `en.ts 在册：${k}`).toBe(true);
    }
  });
});
