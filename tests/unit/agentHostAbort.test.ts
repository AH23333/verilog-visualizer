/**
 * R497 P0-6 尺：agentHost.run 的两颗病根——
 *  · **中断悬挂根**：run 的订阅只在 done/error/rpc-reject 时摘——调用方 abort 后既没事件
 *    也没摘订阅，run Promise 永远悬着（AIPanel 生成器 `await done` 一路挂到永远）。修＝
 *    run 收 AbortSignal，abort 当场摘订阅＋resolve（⛔ reject——「停了」不是「失败了」）。
 *  · **空 sid error 广播**：空 sid 的 error（sidecar 夭亡句）R497 旧形「只投最新活跃轮」——
 *    修的是互相冒充，代价是 F10（15 号档甲·路由）：并发轮在飞＋sidecar 启动即死＝早登记
 *    的轮等不到 done/error 无超时，spinner 挂死到手动停止。F10 修订＝广播全部在飞轮
 *    （后端一颗、agentRun 不带 backend 参——sidecar 启动期死亡对所有在飞轮都是致命的，
 *    投放全部＝正确归属而 ⛔ 冒充）。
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

import { agentSessionId, getAgentHost, onAgentConfigChanged, type AgentEvent } from '../../src/lib/host/agentHost';
import { rpc } from '../../src/lib/host/vscodeHost';

const rpcMock = vi.mocked(rpc);
/** 第 i 轮 run 的 sessionId（rpc('agentRun', { sessionId, … }) 落账里读——sid 是 host 内部生成的）。 */
const sidOf = (i: number): string => (rpcMock.mock.calls[i]?.[1] as { sessionId?: string } | undefined)?.sessionId ?? '';

function pushAgentEvent(e: AgentEvent): void {
  (globalThis as { window: EventTarget }).window.dispatchEvent(new MessageEvent('message', { data: { vvh: 'push', op: 'agent', event: e } }));
}

beforeEach(() => { rpcMock.mockReset(); rpcMock.mockResolvedValue(undefined); });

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

  it('③ 空 sid 的 error 广播全部在飞轮（F10·15 号档甲：旧形只投最新＝早登记的轮等不到 done/error 无超时，spinner 挂死到手动停止）', async () => {
    const host = await getAgentHost();
    const gotOld: AgentEvent[] = [];
    const gotNew: AgentEvent[] = [];
    const pOld = host.run('old', { onEvent: (e) => { gotOld.push(e); } });
    const pNew = host.run('new', { onEvent: (e) => { gotNew.push(e); } });
    const sidOld = sidOf(0);
    expect(sidOf(1), '两轮 sid 各自生成（互不串）').not.toBe(sidOld);
    pushAgentEvent({ sessionId: '', type: 'error', message: 'sidecar 夭亡' });
    // F3（15 号档乙·错误单通道）：error 事件进流即 resolve 收口（⛔ reject——reject＝消费端
    // .catch 把同一句 ⚠ 再推一遍）。双双收口＝各自流里那行 ⚠ 就是它的显示通道。
    await pOld; // 旧形（只投最新）：悬挂——vitest 超时红
    await pNew;
    expect(gotOld.map((e) => e.type), '早登记的轮也吃到（广播＝在飞轮全收，各自收口）').toEqual(['error']);
    expect(gotNew.map((e) => e.type)).toEqual(['error']);
    // 事件之后才起跑的轮 ⛔ 追补（订阅在事件后注册＝天然收不到——广播 ≠ 全局重放）
    const gotLate: AgentEvent[] = [];
    const pLate = host.run('late', { onEvent: (e) => { gotLate.push(e); } });
    pushAgentEvent({ sessionId: sidOf(2), type: 'done' });
    await pLate;
    expect(gotLate.map((e) => e.type), '迟到轮只收自己的事件').toEqual(['done']);
  });

  it('⑤ 在飞轮持有与 RPC 相同的 sessionId；终态、取消、发话失败都摘映射', async () => {
    const host = await getAgentHost();
    const ctrl = new AbortController();
    const p = host.run('hi', undefined, undefined, ctrl.signal);
    const sid = sidOf(0);
    expect(agentSessionId(ctrl.signal)).toBe(sid);
    pushAgentEvent({ sessionId: sid, type: 'done' });
    await p;
    expect(agentSessionId(ctrl.signal)).toBeUndefined();

    const ctrl2 = new AbortController();
    const p2 = host.run('hi2', undefined, undefined, ctrl2.signal);
    ctrl2.abort();
    await p2;
    expect(agentSessionId(ctrl2.signal)).toBeUndefined();

    rpcMock.mockRejectedValueOnce(new Error('rpc down'));
    const ctrl3 = new AbortController();
    await expect(host.run('hi3', undefined, undefined, ctrl3.signal)).rejects.toThrow('rpc down');
    expect(agentSessionId(ctrl3.signal)).toBeUndefined();
  });

  it('④ 进场即 aborted（15 号档甲·F12）：rpc 一枪未发＝后端零动作（旧行为：监听挂在 abort 派发之后永不触发＋rpc 照发＝无头整轮跑完全程）', async () => {
    const host = await getAgentHost();
    const ctrl = new AbortController();
    ctrl.abort(); // 先 abort 后 run：abort 事件已派发，后挂监听永不触发（DOM 语义）
    await expect(host.run('hi', undefined, undefined, ctrl.signal), '当场 resolve（「停了」不是「失败了」）').resolves.toBeUndefined();
    expect(rpcMock, 'agentRun rpc 一枪未发（旧病：rpc 照发＝后端整轮无头执行）').not.toHaveBeenCalled();
  });

  it('⑥ configure 成功后通知同窗读取面刷新', async () => {
    const host = await getAgentHost();
    let refreshed = 0;
    const off = onAgentConfigChanged(() => { refreshed++; });
    try {
      await host.configure('opencode', { model: 'persisted-model' });
      expect(rpcMock).toHaveBeenCalledWith('agentConfig', { backend: 'opencode', config: { model: 'persisted-model' } });
      expect(refreshed).toBe(1);
    } finally {
      off();
    }
  });

  it('⑦ configure 失败时不广播假成功', async () => {
    const host = await getAgentHost();
    let refreshed = 0;
    const off = onAgentConfigChanged(() => { refreshed++; });
    rpcMock.mockRejectedValueOnce(new Error('save failed'));
    try {
      await expect(host.configure('opencode', { model: 'persisted-model' })).rejects.toThrow('save failed');
      expect(refreshed).toBe(0);
    } finally {
      off();
    }
  });
});
