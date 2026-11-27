/**
 * Agent 地基线·批②第二块：**回滚落定时前端线程的截枝**（纯逻辑层，IO 归 CheckpointDock）。
 *
 * 为什么要它：opencode 侧的 revert 只回服务端上下文；屏幕上这条 assistant-ui 线程是我们自己的
 * ——会话退到「第 N 条用户消息之前」，线程就得真少掉从第 N 条起的那一段（留着＝用户看见的
 * 历史与模型记住的历史两张皮，正是回滚要解决的事）。
 *
 * 形状依据（dist 实读 `@assistant-ui/core` message-repository）：导出仓＝
 * `{headId, messages:[{message, parentId}]}` 一颗**树**（parentId 串父子），`headId` 指当前
 * 分支尖。本面板无分支 UI（线性线程），但实现按树走：从 head 回溯出当前链数用户消息，
 * 切掉目标及其**后代**（不动其它分支——有也是别人的现场），head 回指切点的父。
 */
import type { ExportedMessageRepository, ThreadUserMessage } from '@assistant-ui/react';

export interface TruncateOut {
  repo: ExportedMessageRepository;
  /** 真摘掉了几颗（切点＋后代）——0＝没动（见 cut）。 */
  dropped: number;
  /** false＝线程里根本没有第 N 条用户消息（线程已经更短——可能回过/对不上），此时 repo 原样交回。 */
  cut: boolean;
}

/** 迟到回滚只许落回发起它的会话；旧事件缺身份字段时仍按本地会话收口。 */
export function checkpointEventBelongsToConversation(
  event: { localThreadId?: string; ocSessionId?: string },
  binding: { localThreadId: string; ocSessionId?: string },
  selectedLocalThreadId: string,
): boolean {
  return selectedLocalThreadId === binding.localThreadId
    && (!event.localThreadId || event.localThreadId === binding.localThreadId)
    && (!binding.ocSessionId || !event.ocSessionId || event.ocSessionId === binding.ocSessionId);
}

/**
 * 把线程截到「第 ordinal 条用户消息之前」（ordinal 1 基；与服务端 revert 的用户消息序号同一颗）。
 * 非法 ordinal（<1）与「数不到第 N 条」都交 cut:false——⛔ 硬截＝把整段历史误杀。
 */
export function truncateAtUserOrdinal(repo: ExportedMessageRepository, ordinal: number): TruncateOut {
  if (!Number.isInteger(ordinal) || ordinal < 1) return { repo, dropped: 0, cut: false };
  const byId = new Map(repo.messages.map((it) => [it.message.id, it] as const));
  // 从 head 回溯出当前分支链（根→尖）
  const chain: ExportedMessageRepository['messages'] = [];
  for (let cur = repo.headId ?? null; cur; ) {
    const it = byId.get(cur);
    if (!it) break;
    chain.unshift(it);
    cur = it.parentId;
  }
  let seen = 0;
  let cutId: string | null = null;
  for (const it of chain) {
    if (it.message.role !== 'user') continue;
    seen += 1;
    if (seen === ordinal) { cutId = it.message.id; break; }
  }
  if (!cutId) return { repo, dropped: 0, cut: false };
  // 切点＋后代整子树摘掉（迭代到不动点：parent 已摘的孩子也是后代）
  const dead = new Set<string>([cutId]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const it of repo.messages) {
      if (!dead.has(it.message.id) && it.parentId && dead.has(it.parentId)) {
        dead.add(it.message.id);
        grew = true;
      }
    }
  }
  const kept = repo.messages.filter((it) => !dead.has(it.message.id));
  const newHead = byId.get(cutId)?.parentId ?? null;
  return { repo: { headId: newHead, messages: kept }, dropped: dead.size, cut: true };
}

/** 线程里用户消息颗数（名册行「第 N 条消息前」与线程现状对账用——读数⛔ 编）。 */
export function userMessageCount(repo: ExportedMessageRepository): number {
  let cur = repo.headId ?? null;
  const byId = new Map(repo.messages.map((it) => [it.message.id, it] as const));
  let n = 0;
  while (cur) {
    const it = byId.get(cur);
    if (!it) break;
    if (it.message.role === 'user') n += 1;
    cur = it.parentId;
  }
  return n;
}

function headChain(repo: ExportedMessageRepository): ExportedMessageRepository['messages'] {
  const byId = new Map(repo.messages.map((it) => [it.message.id, it] as const));
  const chain: ExportedMessageRepository['messages'] = [];
  for (let cur = repo.headId ?? null; cur; ) {
    const it = byId.get(cur);
    if (!it) break;
    chain.unshift(it);
    cur = it.parentId;
  }
  return chain;
}

/** 当前分支上这颗用户消息的 1 基序号；侧支或找不到＝null（⛔ 拿全树顺序冒充模型历史）。 */
export function userOrdinalForMessage(repo: ExportedMessageRepository, messageId: string): number | null {
  let ordinal = 0;
  for (const it of headChain(repo)) {
    if (it.message.role !== 'user') continue;
    ordinal += 1;
    if (it.message.id === messageId) return ordinal;
  }
  return null;
}

/** 重新生成一颗助手消息＝重跑它前面最近的那颗用户消息；不是把助手自己当 prompt。 */
export function regenerationTarget(repo: ExportedMessageRepository, assistantMessageId: string): { messageId: string; ordinal: number } | null {
  const chain = headChain(repo);
  const at = chain.findIndex((it) => it.message.id === assistantMessageId);
  if (at < 0 || chain[at]?.message.role !== 'assistant') return null;
  let ordinal = 0;
  for (const it of chain.slice(0, at + 1)) if (it.message.role === 'user') ordinal += 1;
  for (let i = at - 1; i >= 0; i -= 1) {
    if (chain[i]?.message.role !== 'user') continue;
    return { messageId: chain[i]!.message.id, ordinal };
  }
  return null;
}

/** 边界 fork 后重跑目标用户消息：只换文本与父链，附件和引用元数据原样随消息带走。 */
export function branchAppendMessage(source: ThreadUserMessage, text: string, parentId: string | null) {
  const { id: _oldId, ...message } = source;
  return {
    ...message,
    content: [{ type: 'text' as const, text }],
    createdAt: new Date(),
    parentId,
    sourceId: source.id,
    runConfig: undefined,
    startRun: true,
  };
}

export interface BranchRequestIdentity {
  sessionId: string;
  localThreadId: string;
  ocSessionId: string;
  userOrdinal: number;
}

/** 分支落定/失败只认发起那一枪；少一个身份字段都不收（迟到事件⛔ 截新线程）。 */
export function branchEventBelongsToRequest(
  event: { type?: string; context?: string; sessionId?: string; localThreadId?: string; ocSessionId?: string; userOrdinal?: number; newOcSessionId?: string },
  request: BranchRequestIdentity,
  kind: 'branched' | 'error',
): boolean {
  if (kind === 'branched') {
    return event.type === 'branched'
      && typeof event.newOcSessionId === 'string' && event.newOcSessionId.length > 0
      && event.sessionId === request.sessionId
      && event.localThreadId === request.localThreadId
      && event.ocSessionId === request.ocSessionId
      && event.userOrdinal === request.userOrdinal;
  }
  return event.type === 'error'
    && event.context === 'branch'
    && event.sessionId === request.sessionId
    && event.localThreadId === request.localThreadId
    && event.ocSessionId === request.ocSessionId
    && event.userOrdinal === request.userOrdinal;
}
