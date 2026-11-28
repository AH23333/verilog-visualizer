/**
 * R590（#19 扩展壳审阅面）：画布浮动 ChatPanel 那一侧的**门面写逐块审阅面**认领臂。
 *
 * 立案（先读后写）：宿主侧的推送腿 qoder 已交（`extension/src/toolRegistry.ts:484-500` 写前算好
 * `writeReviewOf({traceId,tool,rel,uri,old,new})`、`extension.ts:432` 交 `broadcastWriteReview`、
 * `dispatch.ts:126-129` 给每颗画布 post `op:'writeReview'`），而**消费端零命中**：全仓 `writeReview`
 * 在 `src/canvas/` 里一颗都没有 ⇒ 扩展壳的门面写在画布上照旧只有一行回执＝R581 那颗 P1 在扩展壳
 * 的原样复现。装载腿⛔ 补第二次：`installWriteReviewLedger()` 已随 `installHostDocks()` 在两壳都装
 * （`src/canvas/main.tsx:14` → `src/app/hostDockBoot.ts:39`，且那颗尺本就吃 `window` 的
 * `vvh:'push'` 消息＝扩展 webview 的投递形态同款）⇒ 本批只补**认领＋摆脸**。
 *
 * 三条口径：
 *  · 认领走**同一颗账**（`writeReviewLedger.facadeReview`）同一套配对真源（卡面 stdout 里的
 *    `uri`/`rel` ⇄ 推送事件），⛔ 为扩展壳另起第二份配对算式（#147/#154 那族两套真值就是这么长回来的）。
 *  · 呈现件＝桌面那颗 `DiffReviewCard` 本体（`writeReviewLedger.test.ts:202/213` 钉着「一颗本体、
 *    写回不落账侧」），⛔ 第二份呈现件；动手三条腿由 `reviewIo` 按 PROVIDER_CAPS 分岔——
 *    扩展壳走 `readSource`＋`writeTextFile`（`readAnyText`/`deletePath` 是 deskLocal，直摸＝运行期
 *    宿主拒单＝看着像坏掉）。
 *  · 认领 id 要**稳定**：账侧 `claimWriteReview(keys, claimId)` 的「已是我的」那一臂写的是
 *    `claimId && s.claimedBy === claimId` ⇒ 空串认领者每次重渲染都会重新排队、第二次就领不到
 *    （已认领的槽不再算 `open`）。ChatPanel 的行没有 toolCallId 是常态（NDJSON 那颗 tool_use 才带），
 *    故缺它时退化成 `'chat#'+行号` 的稳定行键——⛔ 把桌面那颗匿名臂的毛病复制一遍。
 */
import type { ReactNode } from 'react';
import DiffReviewCard from '../app/DiffReviewCard';
import { facadeReview } from '../app/writeReviewLedger';

/** 认领输入（只取这两颗键，⛔ 依赖整条 Msg 形状＝换脸即散）。 */
export interface ChatReviewInput {
  result?: unknown;
  toolCallId?: string;
}

/** 稳定认领键：有 toolCallId 用它，没有用行键（同一次会话内行序只追加，重渲染同值）。 */
export function chatClaimId(msg: ChatReviewInput, rowIndex: number): string {
  const id = msg.toolCallId;
  return typeof id === 'string' && id !== '' ? id : `chat#${rowIndex}`;
}

/**
 * 这张工具卡要不要摆审阅面、摆哪一份。没推送／配不上／`old` 空＝`undefined`＝卡面照旧只有回执
 * （⛔ 造一份假 diff，也⛔ 摆一张点了打空的卡）。
 */
export function chatReviewFace(msg: ChatReviewInput, rowIndex: number): ReactNode {
  const facade = facadeReview(msg.result, chatClaimId(msg, rowIndex));
  if (!facade) return undefined;
  return <DiffReviewCard path={facade.rel} oldText={facade.old} content={facade.new} />;
}
