import type { ExportedMessageRepository } from '@assistant-ui/react';
import { desktopInvoke } from '../lib/host/desktop';
import { aiThreadStorage, type AiThreadMutationFailure } from './threadStore';
import { t } from '../i18n';

export interface OcThreadMutationResult {
  ok: boolean;
  newOcSessionId?: string;
  alreadyMissing?: boolean;
  userMessageCount?: number;
  message?: string;
}

export type ThreadMutationOutcome<T> =
  | { ok: true; value: T; warning?: string }
  | { ok: false; message: string };

function requestId(operation: string): string {
  try { return `${operation}-${crypto.randomUUID()}`; }
  catch { return `${operation}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; }
}

function localFailure(reason: AiThreadMutationFailure): string {
  switch (reason) {
    case 'last': return t('不能删除最后一个会话。');
    case 'unbound': return t('当前会话还没有可分叉的 AI 历史。');
    case 'stale': return t('会话已变化，本次操作未完成。');
    case 'persist': return t('本地会话名单写入失败。');
    case 'root': return t('工程根尚未就绪或已经变化。');
    case 'missing': return t('当前会话已不存在或不是活动会话。');
  }
}

async function invokeMutation(
  command: 'agent_oc_fork_thread' | 'agent_oc_delete_thread',
  root: string,
  localThreadId: string,
  ocSessionId: string,
): Promise<OcThreadMutationResult | undefined> {
  const id = requestId(command === 'agent_oc_fork_thread' ? 'thread-fork' : 'thread-delete');
  try {
    return await desktopInvoke<OcThreadMutationResult>(command, {
      root,
      requestId: id,
      sessionId: id,
      localThreadId,
      ocSessionId,
    });
  } catch (error) {
    return { ok: false, message: String((error as Error)?.message || error) };
  }
}

async function deleteBackend(root: string, localThreadId: string, ocSessionId: string): Promise<OcThreadMutationResult | undefined> {
  return invokeMutation('agent_oc_delete_thread', root, localThreadId, ocSessionId);
}

async function compensateFork(root: string, localThreadId: string, newOcSessionId: string): Promise<string> {
  const cleanup = await deleteBackend(root, localThreadId, newOcSessionId);
  return cleanup?.ok ? '' : ` ${t('新会话也未能清理：{msg}', { msg: cleanup?.message ?? t('桌面端没有返回结果。') })}`;
}

export async function forkCurrentThread(root: string): Promise<ThreadMutationOutcome<{ localThreadId: string; repo: ExportedMessageRepository }>> {
  const localThreadId = aiThreadStorage.scopeId;
  const binding = await aiThreadStorage.getSessionBinding(localThreadId);
  if (!binding?.ocSessionId) return { ok: false, message: localFailure('unbound') };
  if (aiThreadStorage.scopeId !== localThreadId) return { ok: false, message: localFailure('missing') };
  const backend = await invokeMutation('agent_oc_fork_thread', root, localThreadId, binding.ocSessionId);
  const newOcSessionId = backend?.newOcSessionId?.trim() ?? '';
  if (!backend?.ok || !newOcSessionId) {
    if (newOcSessionId && newOcSessionId !== binding.ocSessionId) {
      return { ok: false, message: `${backend?.message ?? t('分叉结果缺少新会话编号，未切换本地会话。')}${await compensateFork(root, localThreadId, newOcSessionId)}` };
    }
    return { ok: false, message: backend?.message ?? t('桌面端没有返回分叉结果。') };
  }
  if (newOcSessionId === binding.ocSessionId) {
    return { ok: false, message: t('分叉结果把新会话编号写成了源会话编号，未切换本地会话。') };
  }
  const local = await aiThreadStorage.forkThread(localThreadId, binding, newOcSessionId);
  if (!local.ok) {
    return {
      ok: false,
      message: `${localFailure(local.reason)}${await compensateFork(root, localThreadId, newOcSessionId)}`,
    };
  }
  return { ok: true, value: { localThreadId: local.localThreadId, repo: local.repo } };
}

export async function deleteCurrentThread(root: string): Promise<ThreadMutationOutcome<string>> {
  const localThreadId = aiThreadStorage.scopeId;
  const binding = await aiThreadStorage.getSessionBinding(localThreadId);
  if (!binding) return { ok: false, message: localFailure('missing') };
  const list = await aiThreadStorage.listThreads();
  if (list.activeId !== localThreadId || aiThreadStorage.scopeId !== localThreadId) {
    return { ok: false, message: localFailure('missing') };
  }
  if (list.threads.length <= 1) return { ok: false, message: localFailure('last') };

  let backendDeleted = false;
  let warning: string | undefined;
  if (binding.ocSessionId) {
    const backend = await deleteBackend(root, localThreadId, binding.ocSessionId);
    if (!backend?.ok) return { ok: false, message: backend?.message ?? t('桌面端没有返回删除结果。') };
    backendDeleted = true;
    warning = backend.message?.trim() || undefined;
  }
  const local = await aiThreadStorage.deleteThread(localThreadId, binding);
  if (!local.ok) {
    const retry = backendDeleted && local.reason === 'persist'
      ? ` ${t('AI 服务里的会话已删除；再次确认删除即可重试本地收尾。')}`
      : '';
    return { ok: false, message: `${localFailure(local.reason)}${retry}` };
  }
  return { ok: true, value: local.nextActiveId, warning };
}
