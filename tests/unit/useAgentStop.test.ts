/**
 * Agent 停止共享状态机：本地 abort 与后端 killed 回执必须是两件事。
 * 真跑 agentHost 的 WeakMap<AbortSignal, sessionId>，覆盖 false/timeout、同 session 重试、
 * 确认期禁发与卸载停止；⛔ 用源码断言代替行为。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../../src/lib/host/vscodeHost', () => ({ rpc: vi.fn(async () => undefined) }));
vi.mock('../../src/lib/host/desktop', () => ({ desktopAgentAbort: vi.fn(async () => false) }));

class FakeWindow extends EventTarget {
  acquireVsCodeApi(): unknown { return {}; }
}
(globalThis as { window?: unknown }).window = new FakeWindow();

import { createAgentStopController } from '../../src/app/useAgentStop';
import { getAgentHost } from '../../src/lib/host/agentHost';
import { rpc } from '../../src/lib/host/vscodeHost';

const rpcMock = vi.mocked(rpc);
const abortMock = vi.fn<(sessionId: string) => Promise<boolean>>();

async function activeRun() {
  const ctl = new AbortController();
  const stop = createAgentStopController({ abort: abortMock });
  const running = (await getAgentHost()).run('stop me', undefined, undefined, ctl.signal);
  const sessionId = (rpcMock.mock.calls.at(-1)?.[1] as { sessionId?: string } | undefined)?.sessionId ?? '';
  expect(sessionId).not.toBe('');
  expect(stop.track(ctl.signal), '活跃轮登记成功').toBe(true);
  return { ctl, stop, running, sessionId };
}

beforeEach(() => {
  rpcMock.mockReset().mockResolvedValue(undefined);
  abortMock.mockReset().mockResolvedValue(false);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useAgentStop：共享三态回执', () => {
  it('① 点击停止同步取消本地流；killed 回执才进入 stopped', async () => {
    const { ctl, stop, running, sessionId } = await activeRun();
    abortMock.mockResolvedValueOnce(true);
    ctl.abort();
    expect(ctl.signal.aborted, '本地流先取消，不等 Rust').toBe(true);
    expect(abortMock).toHaveBeenCalledWith(sessionId);
    expect(stop.getState().phase, '回执未到仍确认中').toBe('confirming');
    expect(await stop.result()).toBe('killed');
    await running;
    expect(stop.getState().phase).toBe('stopped');
    expect(stop.canSend()).toBe(true);
  });

  it('② false＝no-channel 未确认；重试仍打同一 session', async () => {
    const { ctl, stop, running, sessionId } = await activeRun();
    ctl.abort();
    expect(await stop.result()).toBe('no-channel');
    await running;
    expect(stop.getState()).toMatchObject({ phase: 'unconfirmed', reason: 'no-channel', sessionId });
    expect(stop.canSend(), '未确认时禁止新轮次').toBe(false);

    abortMock.mockResolvedValueOnce(true);
    expect(await stop.stop()).toBe('killed');
    expect(abortMock.mock.calls.map(([id]) => id)).toEqual([sessionId, sessionId]);
    expect(stop.getState()).toMatchObject({ phase: 'stopped', sessionId });
    expect(stop.canSend()).toBe(true);
  });

  it('③ timeout 未确认且可重试', async () => {
    vi.useFakeTimers();
    const { ctl, stop, running, sessionId } = await activeRun();
    abortMock.mockReturnValueOnce(new Promise<boolean>(() => {}));
    ctl.abort();
    const first = stop.result();
    await vi.advanceTimersByTimeAsync(2000);
    expect(await first).toBe('timeout');
    await running;
    expect(stop.getState()).toMatchObject({ phase: 'unconfirmed', reason: 'timeout', sessionId });
    expect(stop.canSend()).toBe(false);

    abortMock.mockResolvedValueOnce(true);
    await stop.stop();
    expect(abortMock.mock.calls.map(([id]) => id)).toEqual([sessionId, sessionId]);
    expect(stop.getState().phase).toBe('stopped');
  });

  it('④ 停止确认期间禁止重发；重复停止复用同一请求', async () => {
    const { ctl, stop, sessionId } = await activeRun();
    let release!: (killed: boolean) => void;
    abortMock.mockReturnValueOnce(new Promise<boolean>((resolve) => { release = resolve; }));
    ctl.abort();
    const pending = stop.result();
    expect(stop.canSend()).toBe(false);
    expect(stop.track(new AbortController().signal), '确认期不能登记新轮').toBe(false);
    const retry = stop.stop();
    expect(abortMock).toHaveBeenCalledTimes(1);
    expect(abortMock).toHaveBeenCalledWith(sessionId);
    release(true);
    expect(await retry).toBe('killed');
    expect(await pending).toBe('killed');
  });

  it('⑤ 卸载/dispose 仍取消本地流并请求同一 session；false 不伪造 stopped', async () => {
    const { ctl, stop, running, sessionId } = await activeRun();
    stop.dispose(() => ctl.abort());
    expect(ctl.signal.aborted).toBe(true);
    expect(abortMock).toHaveBeenCalledTimes(1);
    expect(abortMock).toHaveBeenCalledWith(sessionId);
    expect(await stop.result()).toBe('no-channel');
    await running;
    expect(stop.getState()).toMatchObject({ phase: 'unconfirmed', reason: 'no-channel', sessionId });
  });

  it('⑥ hook 卸载清理确实调用 dispose（两张脸共用同一出口）', () => {
    const src = readFileSync(join(__dirname, '../../src/app/useAgentStop.ts'), 'utf8').replace(/\r\n/g, '\n');
    expect(src).toContain('controller.dispose(cancelRef.current)');
  });

  it('⑦ 会话切换可清掉上一轮的已停止脸；活跃或未确认时⛔ 偷清状态', async () => {
    const { ctl, stop, running } = await activeRun();
    abortMock.mockResolvedValueOnce(true);
    ctl.abort();
    expect(await stop.result()).toBe('killed');
    await running;
    expect(stop.getState().phase).toBe('stopped');
    stop.release(ctl.signal);
    stop.reset();
    expect(stop.getState().phase).toBe('idle');

    const next = await activeRun();
    next.ctl.abort();
    expect(await next.stop.result()).toBe('no-channel');
    await next.running;
    next.stop.release(next.ctl.signal);
    expect(next.stop.getState().phase).toBe('unconfirmed');
    next.stop.reset();
    expect(next.stop.getState().phase).toBe('unconfirmed');
  });
});
