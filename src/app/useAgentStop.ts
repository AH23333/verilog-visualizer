import { useCallback, useEffect, useRef, useState } from 'react';
import { agentSessionId } from '../lib/host/agentHost';
import { desktopAgentAbort, desktopAgentRunState, type AgentRunState } from '../lib/host/desktop';

export const AGENT_STOP_TIMEOUT_MS = 2000;
export const AGENT_STOP_CONFIRMING = '停止确认中…';
export const AGENT_STOP_CHECKING = '正在确认后台状态…';
export const AGENT_STOP_UNCONFIRMED = '停止请求未确认，后台可能仍在运行';
export const AGENT_STOP_RETRY = '重试停止';
export const AGENT_STOP_RECOVER = '检查并解除锁';
export const AGENT_STOP_INACTIVE = '后台已结束，可以继续输入';

export type AgentStopOutcome = 'killed' | 'inactive' | 'no-channel' | 'timeout';
export type AgentStopState =
  | { phase: 'idle' }
  | { phase: 'confirming'; sessionId?: string }
  | { phase: 'checking'; sessionId?: string }
  | { phase: 'stopped'; sessionId?: string; outcome?: 'killed' | 'inactive' }
  | { phase: 'unconfirmed'; sessionId?: string; reason: 'no-channel' | 'timeout' };

export interface AgentStopController {
  getState(): AgentStopState;
  subscribe(listener: () => void): () => void;
  setScope(projectRoot: string): void;
  canSend(): boolean;
  track(signal: AbortSignal, abortRequest?: (sessionId: string) => Promise<boolean>): boolean;
  updateSession(signal: AbortSignal): void;
  release(signal: AbortSignal): void;
  result(): Promise<AgentStopOutcome>;
  reset(): void;
  stop(): Promise<AgentStopOutcome>;
  recover(): Promise<AgentRunState>;
  /** 面板卸载：先取消本地流，再确保同一 session 的停止请求已发出。 */
  dispose(cancel?: () => void): void;
}

interface StopOptions {
  timeoutMs?: number;
  abort?: (sessionId: string) => Promise<boolean>;
  probe?: (sessionId: string) => Promise<AgentRunState>;
  scope?: string;
  supported?: boolean;
}

type UnconfirmedStop = Extract<AgentStopState, { phase: 'unconfirmed' }>;
const retainedStops = new Map<string, UnconfirmedStop>();
const retainedListeners = new Map<string, Set<() => void>>();

function normalizeScope(projectRoot: string): string {
  return projectRoot.trim().replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

function publishRetained(scope: string, state: UnconfirmedStop | null): void {
  if (!scope) return;
  if (state) retainedStops.set(scope, state);
  else retainedStops.delete(scope);
  for (const listener of retainedListeners.get(scope) ?? []) listener();
}

/** 两张脸共用的停止状态机；未确认锁按工程保留，关面板不能绕过后台运行。 */
export function createAgentStopController(options: StopOptions = {}): AgentStopController {
  const timeoutMs = options.timeoutMs ?? AGENT_STOP_TIMEOUT_MS;
  const abort = options.abort ?? desktopAgentAbort;
  const probe = options.probe ?? desktopAgentRunState;
  const supported = options.supported
    ?? (!!options.abort || !!options.probe
      || (typeof window !== 'undefined' && typeof (window as any).__TAURI__?.core?.invoke === 'function'));
  const listeners = new Set<() => void>();
  let state: AgentStopState = { phase: 'idle' };
  let active: { signal: AbortSignal; sessionId?: string; onAbort: () => void; abortRequest?: (sessionId: string) => Promise<boolean> } | null = null;
  let pending: Promise<AgentStopOutcome> | null = null;
  let lastOutcome: AgentStopOutcome | null = null;
  let attempt = 0;
  let scopeKey = '';
  let requestedScopeKey = '';
  let unsubscribeRetained: (() => void) | null = null;
  let disposed = false;

  const emit = (): void => { for (const listener of listeners) listener(); };
  const canSend = (): boolean => (state.phase === 'idle' || state.phase === 'stopped')
    && !(scopeKey && retainedStops.has(scopeKey));
  const retain = (value: UnconfirmedStop, scope = scopeKey): void => { publishRetained(scope, value); };
  const clearRetained = (scope = scopeKey): void => { publishRetained(scope, null); };

  const applyScope = (next: string): void => {
    if (next === scopeKey) return;
    if (scopeKey && state.phase === 'unconfirmed') retain(state);
    unsubscribeRetained?.();
    unsubscribeRetained = null;
    scopeKey = next;
    if (scopeKey) {
      const subscribers = retainedListeners.get(scopeKey) ?? new Set<() => void>();
      const subscribedScope = scopeKey;
      const onChange = (): void => {
        if (active || pending || state.phase === 'confirming' || state.phase === 'checking') return;
        const retained = retainedStops.get(subscribedScope);
        if (retained) state = { ...retained };
        else if (state.phase === 'unconfirmed') state = { phase: 'idle' };
        emit();
      };
      subscribers.add(onChange);
      retainedListeners.set(scopeKey, subscribers);
      unsubscribeRetained = () => {
        subscribers.delete(onChange);
        if (subscribers.size === 0) retainedListeners.delete(subscribedScope);
      };
      const retained = retainedStops.get(scopeKey);
      state = retained ? { ...retained } : { phase: 'idle' };
    } else {
      state = { phase: 'idle' };
    }
    lastOutcome = null;
    emit();
  };

  const reconcileScope = (): void => {
    if (disposed || requestedScopeKey === scopeKey || active || pending
      || state.phase === 'confirming' || state.phase === 'checking') return;
    applyScope(requestedScopeKey);
  };

  const setScope = (projectRoot: string): void => {
    requestedScopeKey = normalizeScope(projectRoot);
    reconcileScope();
  };

  const request = (): Promise<AgentStopOutcome> => {
    if (!supported) return Promise.resolve('no-channel');
    if (state.phase === 'confirming' && pending) return pending;
    if (state.phase === 'checking') return Promise.resolve(lastOutcome ?? 'no-channel');
    if (state.phase === 'stopped') return Promise.resolve('killed');
    const requestScope = scopeKey;
    const sessionId = active?.sessionId
      ?? (active ? agentSessionId(active.signal) : undefined)
      ?? (state.phase === 'unconfirmed' ? state.sessionId : undefined);
    if (!sessionId) {
      lastOutcome = 'no-channel';
      state = { phase: 'unconfirmed', reason: 'no-channel' };
      retain(state, requestScope);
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
      if (currentAttempt === attempt) {
        lastOutcome = outcome;
        state = outcome === 'killed'
          ? { phase: 'stopped', sessionId, outcome: 'killed' }
          : { phase: 'unconfirmed', sessionId, reason: outcome };
        if (outcome === 'killed') clearRetained(requestScope);
        else retain({ phase: 'unconfirmed', sessionId, reason: outcome }, requestScope);
        emit();
      }
      return outcome;
    });
    void backend.then((killed) => {
      if (!killed || currentAttempt !== attempt) return;
      clearRetained(requestScope);
      if (scopeKey === requestScope && state.phase === 'unconfirmed' && state.sessionId === sessionId) {
        lastOutcome = 'killed';
        state = { phase: 'stopped', sessionId, outcome: 'killed' };
        emit();
      }
    }).catch(() => undefined);
    pending = requestPromise;
    retain({ phase: 'unconfirmed', sessionId, reason: 'timeout' }, requestScope);
    void requestPromise.then(() => {
      if (pending === requestPromise) pending = null;
      reconcileScope();
    });
    return requestPromise;
  };

  const recover = async (): Promise<AgentRunState> => {
    if (!supported || (state.phase !== 'unconfirmed' && state.phase !== 'checking')) return 'unknown';
    const recoveryScope = scopeKey;
    const sessionId = state.sessionId;
    const currentAttempt = ++attempt;
    const previous = state.phase === 'unconfirmed' ? state : { phase: 'unconfirmed' as const, sessionId, reason: 'timeout' as const };
    pending = null;
    state = { phase: 'checking', sessionId };
    emit();
    let result: AgentRunState;
    try { result = await probe(sessionId ?? ''); }
    catch { result = 'unknown'; }
    if (currentAttempt !== attempt) return result;
    if (result === 'clear') {
      lastOutcome = 'inactive';
      state = { phase: 'stopped', sessionId, outcome: 'inactive' };
      clearRetained(recoveryScope);
    } else {
      state = previous;
      retain(previous, recoveryScope);
    }
    emit();
    reconcileScope();
    return result;
  };

  if (options.scope) setScope(options.scope);

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setScope,
    canSend,
    track(signal, abortRequest) {
      if (!supported || !canSend()) return false;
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
      reconcileScope();
    },
    result: () => pending ?? Promise.resolve(lastOutcome ?? 'no-channel'),
    reset() {
      if (active || pending || (state.phase !== 'idle' && state.phase !== 'stopped')) return;
      state = { phase: 'idle' };
      lastOutcome = null;
      emit();
    },
    stop: request,
    recover,
    dispose(cancel) {
      disposed = true;
      unsubscribeRetained?.();
      unsubscribeRetained = null;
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
