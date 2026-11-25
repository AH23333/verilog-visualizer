import { useCallback, useEffect, useRef, useState } from 'react';
import { agentSessionId } from '../lib/host/agentHost';
import { desktopAgentAbort } from '../lib/host/desktop';

export const AGENT_STOP_TIMEOUT_MS = 2000;
export const AGENT_STOP_CONFIRMING = '停止确认中…';
export const AGENT_STOP_UNCONFIRMED = '停止请求未确认，后台可能仍在运行';
export const AGENT_STOP_RETRY = '重试停止';

export type AgentStopOutcome = 'killed' | 'no-channel' | 'timeout';
export type AgentStopState =
  | { phase: 'idle' }
  | { phase: 'confirming'; sessionId?: string }
  | { phase: 'stopped'; sessionId?: string }
  | { phase: 'unconfirmed'; sessionId?: string; reason: 'no-channel' | 'timeout' };

export interface AgentStopController {
  getState(): AgentStopState;
  subscribe(listener: () => void): () => void;
  canSend(): boolean;
  track(signal: AbortSignal, abortRequest?: (sessionId: string) => Promise<boolean>): boolean;
  updateSession(signal: AbortSignal): void;
  release(signal: AbortSignal): void;
  result(): Promise<AgentStopOutcome>;
  reset(): void;
  stop(): Promise<AgentStopOutcome>;
  /** 面板卸载：先取消本地流，再确保同一 session 的停止请求已发出。 */
  dispose(cancel?: () => void): void;
}

interface StopOptions {
  timeoutMs?: number;
  abort?: (sessionId: string) => Promise<boolean>;
}

/**
 * 两张脸共用的停止状态机。abort 与 killed 是两条独立事实：
 *  · track 在 host.run 前监听 signal，abort 同步收本地流；sessionId 在 host 建档后补齐。
 *  · 只有 desktopAgentAbort 的 literal true 能进入 stopped；false/2s timeout 保留 sessionId。
 *  · confirming/unconfirmed 禁止新轮次；重试不换 session，也不把本地 cancelled 当进程死亡。
 */
export function createAgentStopController(options: StopOptions = {}): AgentStopController {
  const timeoutMs = options.timeoutMs ?? AGENT_STOP_TIMEOUT_MS;
  const abort = options.abort ?? desktopAgentAbort;
  const listeners = new Set<() => void>();
  let state: AgentStopState = { phase: 'idle' };
  let active: { signal: AbortSignal; sessionId?: string; onAbort: () => void; abortRequest?: (sessionId: string) => Promise<boolean> } | null = null;
  let pending: Promise<AgentStopOutcome> | null = null;
  let lastOutcome: AgentStopOutcome | null = null;
  let attempt = 0;

  const emit = (): void => { for (const listener of listeners) listener(); };
  const canSend = (): boolean => state.phase === 'idle' || state.phase === 'stopped';

  const request = (): Promise<AgentStopOutcome> => {
    if (state.phase === 'confirming' && pending) return pending;
    if (state.phase === 'stopped') return Promise.resolve('killed');
    const sessionId = active?.sessionId
      ?? (active ? agentSessionId(active.signal) : undefined)
      ?? (state.phase === 'unconfirmed' ? state.sessionId : undefined);
    if (!sessionId) {
      lastOutcome = 'no-channel';
      state = { phase: 'unconfirmed', reason: 'no-channel' };
      emit();
      return Promise.resolve('no-channel');
    }

    const currentAttempt = ++attempt;
    state = { phase: 'confirming', sessionId };
    emit();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let backend: Promise<boolean>;
    try { backend = (active?.abortRequest ?? abort)(sessionId); }
    catch { backend = Promise.resolve(false); }
    const requestPromise = Promise.race([
      backend.then((killed) => killed ? 'killed' as const : 'no-channel' as const),
      new Promise<'timeout'>((resolve) => { timer = setTimeout(() => resolve('timeout'), timeoutMs); }),
    ]).then((outcome) => {
      if (timer !== undefined) clearTimeout(timer);
      // 超时后的旧请求不能覆盖用户已经发起的重试结果。
      if (currentAttempt === attempt) {
        lastOutcome = outcome;
        state = outcome === 'killed'
          ? { phase: 'stopped', sessionId }
          : { phase: 'unconfirmed', sessionId, reason: outcome };
        emit();
      }
      return outcome;
    });
    pending = requestPromise;
    void requestPromise.then(() => { if (pending === requestPromise) pending = null; });
    return requestPromise;
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    canSend,
    track(signal, abortRequest) {
      if (!canSend()) return false;
      if (active) signalRelease(active);
      attempt += 1;
      pending = null;
      lastOutcome = null;
      const onAbort = (): void => {
        if (active?.signal !== signal) return;
        active.sessionId ??= agentSessionId(signal);
        void request();
      };
      active = { signal, sessionId: agentSessionId(signal), onAbort, abortRequest };
      state = { phase: 'idle' };
      signal.addEventListener('abort', onAbort, { once: true });
      if (signal.aborted) onAbort();
      else emit();
      return true;
    },
    updateSession(signal) {
      if (active?.signal === signal) active.sessionId = agentSessionId(signal);
    },
    release(signal) {
      if (active?.signal !== signal) return;
      signalRelease(active);
      active = null;
    },
    result: () => pending ?? Promise.resolve(lastOutcome ?? 'no-channel'),
    reset() {
      if (active || pending || (state.phase !== 'idle' && state.phase !== 'stopped')) return;
      state = { phase: 'idle' };
      lastOutcome = null;
      emit();
    },
    stop: request,
    dispose(cancel) {
      if (active && !active.signal.aborted) cancel?.();
      if (!active && (state.phase === 'idle' || state.phase === 'stopped')) return;
      void request();
      if (active) {
        signalRelease(active);
        active = null;
      }
    },
  };
}

function signalRelease(active: { signal: AbortSignal; onAbort: () => void }): void {
  active.signal.removeEventListener('abort', active.onAbort);
}

/** React 薄壳：共享状态机持有同步真相，useState 只负责把回执变化画到脸上。 */
export function useAgentStop() {
  const [controller] = useState(() => createAgentStopController());
  const [state, setState] = useState<AgentStopState>(() => controller.getState());
  const cancelRef = useRef<() => void>(() => {});
  useEffect(() => controller.subscribe(() => setState(controller.getState())), [controller]);
  useEffect(() => () => { controller.dispose(cancelRef.current); }, [controller]);
  const setLocalCancel = useCallback((cancel: () => void): void => { cancelRef.current = cancel; }, []);
  return { state, controller, setLocalCancel };
}
