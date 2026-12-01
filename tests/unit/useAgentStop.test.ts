/**
 * Agent 停止共享状态机：本地 abort 与后端 killed 回执必须是两件事。
 * 真跑 agentHost 的 WeakMap<AbortSignal, sessionId>，覆盖 false/timeout、同 session 重试、
 * 确认期禁发与卸载停止；⛔ 用源码断言代替行为。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../../src/lib/host/vscodeHost', () => ({ rpc: vi.fn(async () => undefined) }));
vi.mock('../../src/lib/host/desktop', () => ({
  desktopAgentAbort: vi.fn(async () => false),
  desktopAgentRunState: vi.fn(async () => 'unknown'),
}));

class FakeWindow extends EventTarget {
  acquireVsCodeApi(): unknown { return {}; }
}
(globalThis as { window?: unknown }).window = new FakeWindow();

import { createAgentStopController } from '../../src/app/useAgentStop';
import { getAgentHost } from '../../src/lib/host/agentHost';
import { rpc } from '../../src/lib/host/vscodeHost';

const rpcMock = vi.mocked(rpc);
const abortMock = vi.fn<(sessionId: string) => Promise<boolean>>();

async function activeRun(options: Partial<Parameters<typeof createAgentStopController>[0]> = {}) {
  const ctl = new AbortController();
  const stop = createAgentStopController({ abort: abortMock, ...options });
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

  it('⑧ timeout 后迟到 true＝已确认停止，保留同 session 并解锁发送', async () => {
    vi.useFakeTimers();
    const { ctl, stop, running, sessionId } = await activeRun();
    let release!: (killed: boolean) => void;
    abortMock.mockReturnValueOnce(new Promise<boolean>((resolve) => { release = resolve; }));
    ctl.abort();
    const first = stop.result();
    await vi.advanceTimersByTimeAsync(2000);
    expect(await first).toBe('timeout');
    await running;
    expect(stop.getState()).toMatchObject({ phase: 'unconfirmed', reason: 'timeout', sessionId });
    expect(stop.canSend()).toBe(false);

    release(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(stop.getState()).toMatchObject({ phase: 'stopped', sessionId });
    await expect(stop.result()).resolves.toBe('killed');
    expect(stop.canSend()).toBe(true);
    expect(abortMock).toHaveBeenCalledTimes(1);
  });

  it('⑨ 旧 attempt 的迟到 true 不能覆盖新一轮重试结果', async () => {
    vi.useFakeTimers();
    const { ctl, stop, running, sessionId } = await activeRun();
    let releaseOld!: (killed: boolean) => void;
    abortMock.mockReturnValueOnce(new Promise<boolean>((resolve) => { releaseOld = resolve; }));
    ctl.abort();
    const first = stop.result();
    await vi.advanceTimersByTimeAsync(2000);
    expect(await first).toBe('timeout');
    await running;

    abortMock.mockResolvedValueOnce(false);
    expect(await stop.stop()).toBe('no-channel');
    releaseOld(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(stop.getState()).toMatchObject({ phase: 'unconfirmed', reason: 'no-channel', sessionId });
    expect(stop.canSend()).toBe(false);
    expect(abortMock.mock.calls.map(([id]) => id)).toEqual([sessionId, sessionId]);
  });

  it('⑫ 没有 session 的未确认停止可探全局运行态并解除锁', async () => {
    const root = 'D:/Projects/stop-retain-no-session';
    const probe = vi.fn(async () => 'clear' as const);
    const stop = createAgentStopController({ scope: root, probe });
    expect(await stop.stop()).toBe('no-channel');
    expect(stop.canSend()).toBe(false);
    expect(await stop.recover()).toBe('clear');
    expect(probe).toHaveBeenCalledWith('');
    expect(stop.getState()).toMatchObject({ phase: 'stopped', outcome: 'inactive' });
    expect(stop.canSend()).toBe(true);
  });

  it('⑬ dispose 解除同根订阅，不再接收其它控制器的锁变化', async () => {
    const root = 'D:/Projects/stop-retain-dispose';
    const probe = vi.fn(async () => 'clear' as const);
    const first = createAgentStopController({ scope: root, probe });
    await first.stop();
    const second = createAgentStopController({ scope: root, probe });
    const listener = vi.fn();
    first.subscribe(listener);
    first.dispose();
    listener.mockClear();
    expect(await second.recover()).toBe('clear');
    expect(listener).not.toHaveBeenCalled();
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

  it('⑩ 关面板再开仍保留同工程的未确认停止，clear 才解锁', async () => {
    const root = 'D:/Projects/stop-retain-reopen';
    const probe = vi.fn(async () => 'clear' as const);
    const first = await activeRun({ scope: root, probe });
    first.ctl.abort();
    expect(await first.stop.result()).toBe('no-channel');
    await first.running;
    first.stop.release(first.ctl.signal);

    const reopened = createAgentStopController({ scope: root, probe });
    expect(reopened.getState()).toMatchObject({ phase: 'unconfirmed', sessionId: first.sessionId });
    expect(reopened.canSend()).toBe(false);
    expect(await reopened.recover()).toBe('clear');
    expect(probe).toHaveBeenCalledWith(first.sessionId);
    expect(reopened.getState()).toMatchObject({ phase: 'stopped', outcome: 'inactive', sessionId: first.sessionId });
    expect(reopened.canSend()).toBe(true);
  });

  it('⑪ active/unknown 探针保持锁；reset 与 track 都不能绕过', async () => {
    vi.useFakeTimers();
    const root = 'D:/Projects/stop-retain-active';
    const probe = vi.fn<() => Promise<'active' | 'unknown'>>()
      .mockResolvedValueOnce('active')
      .mockResolvedValueOnce('unknown');
    const first = await activeRun({ scope: root, probe });
    abortMock.mockReturnValueOnce(new Promise<boolean>(() => {}));
    first.ctl.abort();
    const pending = first.stop.result();
    await vi.advanceTimersByTimeAsync(2000);
    expect(await pending).toBe('timeout');
    await first.running;
    first.stop.release(first.ctl.signal);

    expect(await first.stop.recover()).toBe('active');
    expect(first.stop.getState().phase).toBe('unconfirmed');
    expect(first.stop.canSend()).toBe(false);
    first.stop.reset();
    expect(first.stop.getState().phase).toBe('unconfirmed');
    expect(first.stop.track(new AbortController().signal)).toBe(false);

    expect(await first.stop.recover()).toBe('unknown');
    expect(first.stop.getState().phase).toBe('unconfirmed');
    expect(first.stop.canSend()).toBe(false);

    const otherRoot = createAgentStopController({ scope: 'D:/Projects/stop-retain-other', probe });
    expect(otherRoot.canSend()).toBe(true);
  });

  it('⑭ 无 Tauri 停止桥＝不登记运行、不留下永久锁（⛔ 假报 clear）', async () => {
    const root = 'D:/Projects/stop-unsupported-host';
    const stop = createAgentStopController({ scope: root });
    const ctl = new AbortController();
    expect(stop.track(ctl.signal), '没有停止桥的宿主不许起跑').toBe(false);
    expect(await stop.stop()).toBe('no-channel');
    expect(stop.getState().phase).toBe('idle');
    expect(stop.canSend()).toBe(true);
    const reopened = createAgentStopController({ scope: root, probe: async () => 'clear' });
    expect(reopened.canSend(), '未确认锁没有落进旧根').toBe(true);
  });

  it('⑮ 活跃轮切工程＝停止锁归旧根；旧轮收口后新根恢复可用', async () => {
    const oldRoot = 'D:/Projects/stop-scope-active-old';
    const newRoot = 'D:/Projects/stop-scope-active-new';
    const { ctl, stop, running, sessionId } = await activeRun({ scope: oldRoot, probe: async () => 'clear' });
    stop.setScope(newRoot);
    ctl.abort();
    expect(await stop.result()).toBe('no-channel');
    await running;
    stop.release(ctl.signal);
    expect(stop.getState().phase).toBe('idle');
    expect(stop.canSend()).toBe(true);
    const reopenedOld = createAgentStopController({ scope: oldRoot, probe: async () => 'clear' });
    expect(reopenedOld.getState()).toMatchObject({ phase: 'unconfirmed', sessionId });
    expect(reopenedOld.canSend()).toBe(false);
  });

  it('⑯ 切工程后迟到 true 仍清旧根锁，⛔ 把已杀轮留成新根的永久锁', async () => {
    vi.useFakeTimers();
    const oldRoot = 'D:/Projects/stop-scope-late-old';
    const newRoot = 'D:/Projects/stop-scope-late-new';
    const { ctl, stop, running } = await activeRun({ scope: oldRoot, probe: async () => 'clear' });
    let release!: (killed: boolean) => void;
    abortMock.mockReturnValueOnce(new Promise<boolean>((resolve) => { release = resolve; }));
    ctl.abort();
    const pending = stop.result();
    stop.setScope(newRoot);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await pending).toBe('timeout');
    await running;
    stop.release(ctl.signal);
    expect(stop.getState().phase).toBe('idle');
    release(true);
    await vi.advanceTimersByTimeAsync(0);
    const reopenedOld = createAgentStopController({ scope: oldRoot, probe: async () => 'clear' });
    expect(reopenedOld.canSend(), '迟到 killed 已按旧根清锁').toBe(true);
  });

  it('⑰ 检查后台态时切工程＝检查归旧根；unknown/active 不染新根', async () => {
    const oldRoot = 'D:/Projects/stop-scope-check-old';
    const newRoot = 'D:/Projects/stop-scope-check-new';
    let finish!: (value: 'active') => void;
    const probe = vi.fn(() => new Promise<'active'>((resolve) => { finish = resolve; }));
    const stop = createAgentStopController({ scope: oldRoot, probe });
    expect(await stop.stop()).toBe('no-channel');
    const checking = stop.recover();
    stop.setScope(newRoot);
    finish('active');
    expect(await checking).toBe('active');
    expect(stop.getState().phase).toBe('idle');
    expect(stop.canSend()).toBe(true);
    const reopenedOld = createAgentStopController({ scope: oldRoot, probe: async () => 'clear' });
    expect(reopenedOld.getState().phase).toBe('unconfirmed');
  });
});
