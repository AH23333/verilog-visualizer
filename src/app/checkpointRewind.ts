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
import type { ExportedMessageRepository } from '@assistant-ui/react';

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
