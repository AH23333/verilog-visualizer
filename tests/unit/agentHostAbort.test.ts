/**
 * R497 P0-6 尺：agentHost.run 的两颗病根——
 *  · **中断悬挂根**：run 的订阅只在 done/error/rpc-reject 时摘——调用方 abort 后既没事件
 *    也没摘订阅，run Promise 永远悬着（AIPanel 生成器 `await done` 一路挂到永远）。修＝
 *    run 收 AbortSignal，abort 当场摘订阅＋resolve（⛔ reject——「停了」不是「失败了」）。
 *  · **空 sid error 定向**：空 sid 的 error（sidecar 夭亡句）旧行为＝谁的 run 都放行——
 *    并发两轮时同一条错误进每个轮的流（互相冒充）；修＝只投**最新**活跃轮。
 * acceptsRunEvent 纯函数语义另有主人（agentHostFilter.test.ts 钉——⛔ 在这里改判据）。
 * @vitest-environment node
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../src/lib/host/vscodeHost', () => ({ rpc: vi.fn(async () => undefined) }));

// node 环境没有 window：手装一颗（agentHost 只用 addEventListener；getAgentHost 只问
// acquireVsCodeApi 在不在）。事件注入走 dispatchEvent(MessageEvent)。
class FakeWindow extends EventTarget {
  acquireVsCodeApi(): unknown { return {}; }
}
(globalThis as { window?: unknown }).window = new FakeWindow();

import { getAgentHost, type AgentEvent } from '../../src/lib/host/agentHost';
import { rpc } from '../../src/lib/host/vscodeHost';

const rpcMock = vi.mocked(rpc);
/** 第 i 轮 run 的 sessionId（rpc('agentRun', { sessionId, … }) 落账里读——sid 是 host 内部生成的）。 */
const sidOf = (i: number): string => (rpcMock.mock.calls[i]?.[1] as { sessionId?: string } | undefined)?.sessionId ?? '';

function pushAgentEvent(e: AgentEvent): void {
  (globalThis as { window: EventTarget }).window.dispatchEvent(new MessageEvent('message', { data: { vvh: 'push', op: 'agent', event: e } }));
}

beforeEach(() => { rpcMock.mockClear(); });

describe('agentHost.run：中断悬挂根＋空 sid error 定向（R497 P0-6）', () => {
  it('① abort＝订阅当场摘＋Promise resolve（旧行为：悬挂——永远不来事件＝永远不醒）', async () => {
    const host = await getAgentHost();
    const got: AgentEvent[] = [];
    const ctrl = new AbortController();
    const p = host.run('hi', { onEvent: (e) => { got.push(e); } }, undefined, ctrl.signal);
    ctrl.abort();
    await p; // 旧实现＝超时红（run Promise 无人 resolve）
    pushAgentEvent({ sessionId: 'whatever', type: 'text', text: 'late' });
    expect(got, 'abort 后订阅已摘——迟发事件不进这轮').toEqual([]);
  });

  it('② abort 后 rpc-reject 不翻失败脸（Promise 已 resolve——「停了」不是「失败了」）', async () => {
    const host = await getAgentHost();
    const ctrl = new AbortController();
    const p = host.run('hi', undefined, undefined, ctrl.signal);
    ctrl.abort();
    await expect(p).resolves.toBeUndefined();
  });

  it('③ 空 sid 的 error 只投最新活跃轮（并发两轮——旧轮不吃这条；自己的事件照收照收尾）', async () => {
    const host = await getAgentHost();
    const gotOld: AgentEvent[] = [];
    const gotNew: AgentEvent[] = [];
    const pOld = host.run('old', { onEvent: (e) => { gotOld.push(e); } });
    const pNew = host.run('new', { onEvent: (e) => { gotNew.push(e); } });
    const sidOld = sidOf(0);
    expect(sidOf(1), '两轮 sid 各自生成（互不串）').not.toBe(sidOld);
    pushAgentEvent({ sessionId: '', type: 'error', message: 'sidecar 夭亡' });
    // F3（15 号档乙·错误单通道）：error 也 resolve 收口（⛔ reject——reject＝消费端 .catch 把
    // 同一句 ⚠ 再推一遍：AIPanel 的 .catch 与 ChatPanel 的 catch 同构，两头各双渲染）。
    // 错误本身已作为事件进流（gotNew 那行就是它的显示通道）。
    await pNew;
    expect(gotNew.map((e) => e.type)).toEqual(['error']);
    expect(gotOld, '旧轮不吃这条（旧行为：同一条错误进每个轮的流＝互相冒充）').toEqual([]);
    // 旧轮不受牵连：自己的事件照收、done 照收尾
    pushAgentEvent({ sessionId: sidOld, type: 'text', text: 'ok' });
    pushAgentEvent({ sessionId: sidOld, type: 'done' });
    await pOld;
    expect(gotOld.map((e) => e.type)).toEqual(['text', 'done']);
  });

  it('④ 进场即 aborted（15 号档甲·F12）：rpc 一枪未发＝后端零动作（旧行为：监听挂在 abort 派发之后永不触发＋rpc 照发＝无头整轮跑完全程）', async () => {
    const host = await getAgentHost();
    const ctrl = new AbortController();
    ctrl.abort(); // 先 abort 后 run：abort 事件已派发，后挂监听永不触发（DOM 语义）
    await expect(host.run('hi', undefined, undefined, ctrl.signal), '当场 resolve（「停了」不是「失败了」）').resolves.toBeUndefined();
    expect(rpcMock, 'agentRun rpc 一枪未发（旧病：rpc 照发＝后端整轮无头执行）').not.toHaveBeenCalled();
  });
});
