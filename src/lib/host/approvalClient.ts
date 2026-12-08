/** 会话内审批收口：桥与 opencode 问询共用同一收件箱，React 卡在当前会话原位呈现。 */
import { t } from '../../i18n';
import { renderApprovalFacts, type ApprovalFacts } from '../../../shared/approvalFacts';
import { bridgeAgentApproval, bridgeAgentApprovalChoice, desktopInvoke } from './desktop';
import { isSettled, markSettled } from './approvalSettledLedger';   // F17：结算账持久段（重载/逐出后桥侧重投⛔ 鬼卡）

interface ApprovalEvent { approvalId: string, tool?: string, response?: string, facts?: unknown, outside?: string, choices?: string[], warn?: string, caller?: string, diff?: unknown }

/** 宿主递来的事实＝系统边界外的东西：认形状，认不出来一律折成 `none`（卡照出，⛔ 一句假事实）。 */
export function factsOf(ev: ApprovalEvent): ApprovalFacts {
  const f = ev.facts as Partial<ApprovalFacts> | undefined;
  if (!f || typeof f !== 'object') return { kind: 'none' };
  if (f.kind === 'writeTextFile') return { kind: 'writeTextFile', target: String(f.target ?? ''), bytes: Number(f.bytes ?? 0), overwrite: f.overwrite === true };
  if (f.kind === 'delete') return { kind: 'delete', target: String(f.target ?? '') };
  if (f.kind === 'importLegacy') return { kind: 'importLegacy', count: Number(f.count ?? 0), bytes: Number(f.bytes ?? 0), names: Array.isArray(f.names) ? f.names.map(String) : [] };
  // user.* 两族（RT-16②）：两翼都在供事实（shared/approvalFacts.ts 与 Rust approval.rs），
  // 这颗守卫漏掉＝卡面落 none 空白票——人批的是「一个名字」而非要跑的脚本指纹（换绑攻击的第②半）。
  if (f.kind === 'userToolInstall') return {
    kind: 'userToolInstall',
    name: String(f.name ?? ''),
    version: String(f.version ?? ''),
    scriptBytes: Number(f.scriptBytes ?? 0),
    scriptLines: Number(f.scriptLines ?? 0),
    sha256Head12: String(f.sha256Head12 ?? ''),
    declaredInputs: Array.isArray(f.declaredInputs) ? f.declaredInputs.map(String) : [],
    selfTestExpectKeys: Array.isArray(f.selfTestExpectKeys) ? f.selfTestExpectKeys.map(String) : [],
    fullScriptAvailable: true,
  };
  if (f.kind === 'userToolUninstall') return {
    kind: 'userToolUninstall',
    name: String(f.name ?? ''),
    version: String(f.version ?? ''),
    sha256Head12: String(f.sha256Head12 ?? ''),
  };
  // Agent 地基线：exec 型补进守卫（R250 加进 ApprovalFacts 时这颗函数没跟上——opencode 的
  // bash 问询折 exec 在此被落成 none，卡上只剩标题没有命令句，r422 [1] 当场咬出）。
  if (f.kind === 'exec') return { kind: 'exec', command: String(f.command ?? '') };
  // R492 批量清账（r422 同族病：宿主递了事实、消费方守卫没跟上＝事实行整条吞掉、人批一张盲票）：
  // appendTextFile（R456 起桌面有臂）／patchCell（R489 两壳同臂）／reloadHost（R492 §8.4-1）
  // 三颗都在 facts_for 供事实而这里折 none＝卡面那句「这次动的是什么」整行消失。
  if (f.kind === 'appendTextFile') return { kind: 'appendTextFile', target: String(f.target ?? ''), bytes: Number(f.bytes ?? 0) };
  if (f.kind === 'patchCell') return { kind: 'patchCell', target: String(f.target ?? ''), id: String(f.id ?? ''), action: f.action === 'delete' ? 'delete' : 'patch', setKeys: Array.isArray(f.setKeys) ? f.setKeys.map(String) : [] };
  if (f.kind === 'reloadHost') return { kind: 'reloadHost' };
  // R493 §8.4-2：runTests（测试窄门）——r422 同族第四颗：filter 空串归一 undefined（「整套」句）。
  if (f.kind === 'runTests') return { kind: 'runTests', suite: String(f.suite ?? ''), filter: String(f.filter ?? '') || undefined };
  // R503（#193·A7 前半刀）：restoreSnapshot（快照回写逃生门——R327）——r422 同族第五颗：
  // 桌面 facts_for 与 shared 折句都供了，这里折 none＝回退卡念不出退哪颗回哪版，人批盲票。
  if (f.kind === 'restoreSnapshot') return { kind: 'restoreSnapshot', target: String(f.target ?? ''), seq: Number(f.seq ?? 0) };
  // R505（#193·A6 设置写）：setConfig（agent 侧设置写通道）——r422 同族第六颗：value 原样进卡
  //（string/number/boolean 之外折空串，与 shared/approvalFacts.ts 的 setConfig 臂同口径——
  // 类型闸在点头之后的 handler，卡面⛔ 预判名册）。
  if (f.kind === 'setConfig') return { kind: 'setConfig', key: String(f.key ?? ''), value: typeof f.value === 'string' || typeof f.value === 'number' || typeof f.value === 'boolean' ? f.value : '' };
  // R507（33 号档 §2 A3）：editGraph（整图手术）／undoEdit（撤销票）——r422 同族第七、八颗：
  // 两翼都供事实（shared/approvalFacts 与 Rust approval.rs），这里折 none＝手术单/枪号整行吞掉，人批盲票。
  if (f.kind === 'editGraph') return { kind: 'editGraph', target: String(f.target ?? ''), opCount: Number(f.opCount ?? 0), opKinds: Array.isArray(f.opKinds) ? f.opKinds.map(String) : [] };
  if (f.kind === 'undoEdit') return { kind: 'undoEdit', batchId: Number(f.batchId ?? 0) };
  return { kind: 'none' };
}

/**
 * R491 §8.4-3（AGENT_PRODUCT_GAP G10）：写前审批的 diff 预览载荷（fs.writeTextFile）——走**事件体
 * 独立键** `diff`（⛔ 进 facts：facts＝纯函数实参折叠，盘上旧文进不去；与 outside/warn/caller 同族）。
 * 四态（Rust write_diff_preview 供）：正常／新档（created）＝old+new 双串；超帽（单侧 200KB）／
 * 盘上旧文读不出（非 UTF-8 等）／目标路径解析失败＝三颗旗——各折各的诚实注（⛔ 静默：人不知道
 * 没看全就点头＝呈现不全的审批失效）。
 */
export type DiffPreview =
  | { kind: 'diff'; old: string; new: string; created: boolean }
  | { kind: 'capped' }
  | { kind: 'unreadable' }
  | { kind: 'unavailable' };

/** 事件体 diff 键的形状守卫（factsOf 同款纪律：认形状，认不出＝null，⛔ 假预览——没有就是没有）。 */
export function diffOf(ev: ApprovalEvent): DiffPreview | null {
  const d = ev.diff as Partial<{ old: string; new: string; created: boolean; capped: boolean; unreadable: boolean; unavailable: boolean }> | undefined;
  if (!d || typeof d !== 'object') return null;
  if (d.capped === true) return { kind: 'capped' };
  if (d.unreadable === true) return { kind: 'unreadable' };
  if (d.unavailable === true) return { kind: 'unavailable' };
  if (typeof d.old === 'string' && typeof d.new === 'string') return { kind: 'diff', old: d.old, new: d.new, created: d.created === true };
  return null;
}

/** 三态旗的诚实注（句子归这颗 t()——宿主⛔ 拼人话，R224／#143 同纪律）。 */
function diffNoteOf(diff: DiffPreview): string {
  if (diff.kind === 'capped') return t('改动超过预览上限（单侧 200KB），未内嵌改动预览——点头前请打开文件核对');
  if (diff.kind === 'unreadable') return t('盘上现文读不出，未内嵌改动预览——点头前自己开档核对');
  if (diff.kind === 'unavailable') return t('目标路径解析失败，未内嵌改动预览——点头前自己开档核对');
  return '';
}
let installed = false;
let ocInstalled = false;

// ── R497 P0-2（wb34 UI 全面深度审查）：结算/堆叠/排队账 ─────────────────────────
// F17（15 号档甲·幂等）：结算账搬进 approvalSettledLedger（localStorage 持久段——重载/长会话
// 逐出后桥侧重投 ⛔ 重挂还能点的鬼卡）；本文件只留接线：两 dock 的闸（isSettled）＋settle 两臂
// 的记账（markSettled——ok/fail 都记，失败脸那族恰是桥侧还会重投的那族）。

// F9（15 号档甲·存档）：审批结算广播。流内指路线（AIPanel 那行「⚠ 等待审批：…——审批在
// 当前会话内。」落盘存档）的回收真源——settle.ok（应答回执落地）那一刻广播 {approvalId,
// response}，订阅方（AIPanel）把指路线翻成已应答脸。fail 不广播：卡转失败脸、桥侧等超时自拒
// ——对那颗审批「还在等」仍是真话，⛔ 提前翻脸。⛔ 这里自己碰流内内容（审批归审批，流归流）。
export interface ApprovalSettledInfo { approvalId: string; response: string }
type SettledSub = (info: ApprovalSettledInfo) => void;
const settledSubs = new Set<SettledSub>();
/** 订阅审批结算（返回退订函数）。fire 点＝replyInlineApproval 的 settle.ok（应答回执落地那一刻）。 */
export function onApprovalSettled(cb: SettledSub): () => void {
  settledSubs.add(cb);
  return () => { settledSubs.delete(cb); };
}
function notifyApprovalSettled(info: ApprovalSettledInfo): void {
  for (const s of settledSubs) s(info);
}

/** 卡面正文折展的口径（安全线在案：「呈现不全＝审批失效」——超过 APPROVAL_DETAIL_CAP 的正文
 *  只露头＋**明示还有多少字没显示**，并给点开看全的钮；绝不能让卡面看着像「你已经看完了」。 */
export const APPROVAL_DETAIL_CAP = 320;

/** 折展判定的纯算子（node 单测直跑——⛔ 卡面 DOM 里再写第二份）。
 *  返回 null＝不用折（短正文原样）；否则 head＝露头、hidden＝没显示的字数（⛔ 让用户以为看全了）。 */
export function collapseDetail(detail: string, cap: number = APPROVAL_DETAIL_CAP): { head: string; hidden: number } | null {
  if (detail.length <= cap) return null;
  return { head: detail.slice(0, cap), hidden: detail.length - cap };
}

/** 审批回执失败的「吞 or 留痕」判（纯算子上提，R421 同款测试面）：
 *  true＝照设计吞（只 NOT_FOUND 那一族——那颗已被超时/先前回执结算，迟到的人为已结算的案再点一次⛔ 改变任何事）；
 *  false＝⛔ 静默（桥死/面闸/兜底——人点了「允许」而桥侧干等 540s 才自拒，屏上不能一句真话都没有）。 */
export function shouldSwallowApprovalReplyError(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === 'NOT_FOUND';
}

/** 审批钮的描述（value＝应答回传的原子；活闸按它认钮——⛔ 按钮面文案）。 */
export interface ApprovalCardButton {
  value: string;
  label: string;
  primary?: boolean;
}

/** R667ci：审批结算句里的 response 是上游原子（allow/deny/once/…），⛔ 直接端给用户。
 *  这里只做「原子→用户语言」的单一映射；未知原子原样返回，不编词。 */
export function approvalResponseLabel(value: string): string {
  switch (value) {
    case 'allow':
    case 'once': return t('允许');
    case 'session': return t('本会话允许');
    case 'permanent': return t('永久允许');
    case 'always': return t('本会话不再问');
    case 'deny':
    case 'reject': return t('拒绝');
    default: return value;
  }
}

/** R497 P0-2（wb34）：应答回调的结算句柄——ok()＝回执落地（或 NOT_FOUND 已被结算）收卡；
 *  fail(err)＝其余失败，原卡位转失败脸（⛔ 静默：人点了「允许」而桥侧干等 540s 才自拒）。 */
export interface ApprovalReplySettle {
  ok(): void;
  /** 确定没送达（终态失败）：记结算账，原卡转失败脸。 */
  fail(err: unknown): void;
  /** 送达与否未知（命令已发出但回执没到／sidecar 未确认）：⛔ 记结算账，卡留可重试位。 */
  unknown(err: unknown): void;
}

export interface ApprovalCardOpts {
  id: string;
  tool: string;
  title: string;
  detail: string;
  buttons: ApprovalCardButton[];
  onReply: (value: string, settle: ApprovalReplySettle) => void;
  diff?: DiffPreview;
}

export interface InlineApprovalRecord {
  opts: ApprovalCardOpts;
  phase: 'pending' | 'replying' | 'error';
  response?: string;
  error?: string;
}

const inlineApprovals = new Map<string, InlineApprovalRecord>();
const inlineApprovalSubs = new Set<() => void>();
let inlineApprovalSnapshot: readonly InlineApprovalRecord[] = [];
let approvalSurface = 'aipanel';
const approvalSurfaceSubs = new Set<() => void>();

function emitInlineApprovals(): void {
  inlineApprovalSnapshot = Array.from(inlineApprovals.values());
  for (const cb of inlineApprovalSubs) cb();
}

export function subscribeInlineApprovals(cb: () => void): () => void {
  inlineApprovalSubs.add(cb);
  return () => { inlineApprovalSubs.delete(cb); };
}

export function getInlineApprovalSnapshot(): readonly InlineApprovalRecord[] {
  return inlineApprovalSnapshot;
}

export function claimApprovalSurface(id: string): void {
  if (approvalSurface === id) return;
  approvalSurface = id;
  for (const cb of approvalSurfaceSubs) cb();
}

export function subscribeApprovalSurface(cb: () => void): () => void {
  approvalSurfaceSubs.add(cb);
  return () => { approvalSurfaceSubs.delete(cb); };
}

export function getApprovalSurfaceSnapshot(): string {
  return approvalSurface;
}

export function presentApprovalCard(opts: ApprovalCardOpts): void {
  if (isSettled(opts.id) || inlineApprovals.has(opts.id)) return;
  inlineApprovals.set(opts.id, { opts, phase: 'pending' });
  emitInlineApprovals();
}

function replyErrorText(err: unknown): string {
  const code = (err as { code?: string } | null)?.code;
  if (code) return t('错误码：{code}', { code });
  if (err instanceof Error && err.message) return err.message;
  return t('（无错误详情）');
}

export function replyInlineApproval(id: string, value: string): void {
  const record = inlineApprovals.get(id);
  if (!record || (record.phase !== 'pending' && record.phase !== 'error')) return;
  inlineApprovals.set(id, { ...record, phase: 'replying', response: value });
  emitInlineApprovals();
  record.opts.onReply(value, {
    ok(): void {
      markSettled(id);
      notifyApprovalSettled({ approvalId: id, response: value });
      inlineApprovals.delete(id);
      emitInlineApprovals();
    },
    fail(err: unknown): void {
      console.error('[审批回执] 落地失败（会话内已显示失败原因，桥侧等超时自拒）：', err);
      markSettled(id);
      inlineApprovals.set(id, { ...record, phase: 'error', error: replyErrorText(err) });
      emitInlineApprovals();
    },
    unknown(err: unknown): void {
      // 送达与否未知：⛔ 写结算账（写＝以后不再收这张回执，模型可能还在等）；卡转失败脸但
      // 保留原按钮可重试（54-1：写入 stdin 成功不等于 sidecar 已处理）。
      console.error('[审批回执] 未确认送达（卡保留可重试）：', err);
      const current = inlineApprovals.get(id);
      if (!current || current.phase !== 'replying') return;
      inlineApprovals.set(id, { ...record, phase: 'error', error: replyErrorText(err) });
      emitInlineApprovals();
    },
  });
}

export function dismissInlineApproval(id: string): void {
  if (inlineApprovals.delete(id)) emitInlineApprovals();
}

export function installApprovalDock(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('message', (ev: MessageEvent) => {
    const d = ev.data as { vvh?: string, op?: string, event?: ApprovalEvent } | undefined;
    if (!d || d.vvh !== 'push' || d.op !== 'approval' || !d.event) return;
    const e = d.event;
    if (typeof e.approvalId !== 'string' || !e.approvalId) return;
    if (typeof e.response === 'string') {
      markSettled(e.approvalId);
      notifyApprovalSettled({ approvalId: e.approvalId, response: e.response });
      inlineApprovals.delete(e.approvalId);
      emitInlineApprovals();
      return;
    }
    if (inlineApprovals.has(e.approvalId)) return; // 重复事件⛔ 叠两张
    if (isSettled(e.approvalId)) return; // 已结算的案重发⛔ 鬼卡（R497 P0-2／wb34 P1#5：答完还能再答；F17：账持久——重载/逐出后也拦得住）
    // §2.3 第二梯队（工程外三档）：choices 在场＝ask 档三选一授权卡（本会话允许/永久允许/拒绝）；
    // outside 在场而 choices 缺席＝auto 档破坏性的二值警示卡。同一颗 op、同一张卡——verdict 域扩展（⛔ 第三套审批）。
    const choices = Array.isArray(e.choices) && e.choices.length ? e.choices : null;
    const facts = factsOf(e);
    const rendered = facts.kind === 'none' ? '' : renderApprovalFacts(facts, t);
    // 本机信任域②：哪颗进程在请求——数据＝宿主从 OS 现读的管道客户端 pid＋进程名（⛔ 收客户端自报），
    // 句子归这颗 t()（R224／#143：宿主⛔ 拼人话）。缺席＝老客户端／进程内直发⇒⛔ 编一行。
    // 摆在最前：人先看清「是谁在要这颗权限」，再看它要对什么动手。
    const callerLine = typeof e.caller === 'string' && e.caller
      ? t('请求方进程：{face}', { face: e.caller })
      : '';
    const outsideLine = typeof e.outside === 'string' && e.outside
      ? (choices
        ? t('目标在工程外（逃生舱，缺省每次询问）：{path}', { path: e.outside })
        : t('目标在工程外（逃生舱）：{path}', { path: e.outside }))
      : '';
    // §2.3 第二梯队：warn 行＝降级警示（fs.delete「快照不可用」支——数据＝原因串，句子归这颗 t()）
    const warnLine = typeof e.warn === 'string' && e.warn
      ? t('快照不可用：{why}——删这颗没有回退网兜底', { why: e.warn })
      : '';
    // R491 §8.4-3：写前 diff 预览（fs.writeTextFile）——事件体 diff 键四态；正常态交给会话内卡渲染，
    // 三态旗折诚实注进 detail（⛔ 静默——人不知道没看全就点头＝呈现不全的审批失效）。
    const diff = diffOf(e);
    const diffNoteLine = diff && diff.kind !== 'diff' ? diffNoteOf(diff) : '';
    presentApprovalCard({
      id: e.approvalId,
      tool: e.tool ?? '',
      title: t('⚠ AI 请求执行：{tool}', { tool: e.tool ?? '' }),
      // 事实（宿主递）→ 句子（这张卡的 t()）：R224 之前这一行念的是宿主拼好的整句中文，
      // 切语言也不翻译，也正是 #143 剩下的那半颗。顺序＝人点头前要读到的四件事：谁在请求（本机信任域②）
      // → 为什么这一枪要人点头（工程外行）→ 降级警示 → 它要对什么动手（事实行）→ 没给 diff 预览的诚实注。
      detail: [callerLine, outsideLine, warnLine, rendered, diffNoteLine].filter(Boolean).join('\n'),
      diff: diff && diff.kind === 'diff' ? diff : undefined,
      buttons: choices
        ? [
          { value: 'deny', label: t('拒绝') },
          // 审查线 P3-7（用户拍板）：默认钮＝本会话允许（绿底高亮位）；永久允许必须专门点——
          // 最危险的一档不许占最顺手的位置。
          { value: 'session', label: t('本会话允许'), primary: true },
          { value: 'permanent', label: t('永久允许') },
        ]
        : [
          { value: 'deny', label: t('拒绝') },
          { value: 'allow', label: t('允许'), primary: true },
        ],
      onReply: (value, settle) => {
        // 吞的只许 NOT_FOUND 那一族（已被超时/先前回执结算）——照旧收卡；其余失败（桥死/面闸/兜底）
        // ＝原卡位转失败脸（R497 P0-2／wb34：旧形点钮即收卡＋console 兜底＝屏上 9 分钟零真话）。
        const swallow = (err: unknown): void => {
          if (shouldSwallowApprovalReplyError(err)) { settle.ok(); return; }
          settle.fail(err);
        };
        if (choices) {
          bridgeAgentApprovalChoice(e.approvalId, value).then(() => settle.ok()).catch(swallow);
        } else {
          bridgeAgentApproval(e.approvalId, value === 'allow').then(() => settle.ok()).catch(swallow);
        }
      },
    });
  });
}

/**
 * Agent 地基线（批①）：opencode 的 permission 问询（sidecar 翻译 permission.updated → op:agent 流里
 * type=approval）→ **同一会话内审批收件箱**，应答走 `agent_oc_reply` tauri command（⛔ agentApproval RPC——
 * 那颗归 approval.rs 的 mcpserver 审批账，认不出 opencode 的 permissionId）。
 * 三钮照 opencode 应答枚举：reject（拒绝）／once（仅这次）／always（本会话不再问——opencode 按建议
 * pattern 记住，与 MCP 修复线「三档」的"自动审批"是同一族语义，落位由它那侧接管）。
 */
/** sidecar 处置回执帽：等它把 permission 真送进 server 并回 approval-settled；超时只报「未确认」，⛔ 假收卡。 */
export const OC_REPLY_ACK_TIMEOUT_MS = 30_000;

export function installOcApprovalDock(): void {
  if (ocInstalled || typeof window === 'undefined') return;
  ocInstalled = true;
  // approvalId → 正在等 sidecar 处置回执的卡。command resolve 只表示 NDJSON 已写进 stdin，
  // 真送达以 sidecar 的 approval-settled 为准（54-1：stdin 写入成功⛔ 当已送达）。
  const awaitingAck = new Map<string, { settle: ApprovalReplySettle; timer: number }>();
  const finishAck = (approvalId: string): { settle: ApprovalReplySettle; timer: number } | null => {
    const hit = awaitingAck.get(approvalId);
    if (!hit) return null;
    window.clearTimeout(hit.timer);
    awaitingAck.delete(approvalId);
    return hit;
  };
  window.addEventListener('message', (ev: MessageEvent) => {
    const d = ev.data as { vvh?: string, op?: string, event?: { type?: string; approvalId?: string; tool?: string; title?: string; pattern?: string; facts?: unknown; ocSessionId?: string; message?: string } } | undefined;
    if (!d || d.vvh !== 'push' || d.op !== 'agent' || !d.event) return;
    const e = d.event;
    if (e.type === 'approval-settled') {
      if (typeof e.approvalId !== 'string' || !e.approvalId) return;
      const hit = finishAck(e.approvalId);
      if (hit) { hit.settle.ok(); return; }
      // 回执晚于前端超时/用户「知道了」：这张卡已不在等账上，但服务端确实已结算。
      // 补记账并摘掉同名 oc 卡，防 sidecar 重投 approval 时复活鬼卡。
      const cardId = 'oc-' + e.approvalId;
      markSettled(cardId);
      if (inlineApprovals.delete(cardId)) emitInlineApprovals();
      return;
    }
    if (e.type === 'approval-reply-failed') {
      if (typeof e.approvalId !== 'string' || !e.approvalId) return;
      const hit = finishAck(e.approvalId);
      if (hit) hit.settle.unknown(new Error(e.message || t('审批应答没有送达审批服务——超时后会自动拒绝。')));
      return;
    }
    if (e.type !== 'approval') return;
    if (typeof e.approvalId !== 'string' || !e.approvalId) return;
    const cardId = 'oc-' + e.approvalId;
    if (inlineApprovals.has(cardId)) return; // 重复事件⛔ 叠两张
    if (isSettled(cardId)) return; // 已结算的案重发⛔ 鬼卡（R497 P0-2／wb34 P1#5：答完还能再答；F17：账持久——重载/逐出后也拦得住）
    const facts = factsOf({ approvalId: e.approvalId, tool: e.tool ?? '', facts: e.facts });
    const rendered = renderApprovalFacts(facts, t);
    presentApprovalCard({
      id: cardId,
      tool: e.tool ?? 'tool',
      title: t('⚠ AI 请求执行：{tool}', { tool: e.tool ?? 'tool' }),
      // edit/write 折得出事实（目标/字节/盖档）⇒ 事实句；bash 折成 exec 命令句；折不出＝「没交代细节」
      // 那句归位＋title 原句（opencode 给的人话）——⛔ 拿占位句冒充详情（facts 折形纪律：没有就是没有）。
      detail: [rendered === t('（这颗工具没交代细节）') ? '' : rendered, e.title ?? ''].filter(Boolean).join('\n'),
      buttons: [
        { value: 'reject', label: t('拒绝') },
        { value: 'always', label: t('本会话不再问') },
        { value: 'once', label: t('仅这次'), primary: true },
      ],
      onReply: (value, settle) => {
        // command 失败（sidecar 死/管道断）＝原卡位失败脸（R497 P0-2／wb34：之前只 console 留痕，
        // 屏上无声）；已被 abort 收尸的尸卡点不动＝sidecar 那侧照实出 error 事件，这层只管 invoke 本身的死法。
        // 54-1：resolve 只算「已写进 stdin」，收卡必须等 sidecar 的 approval-settled（它 await 完
        // POST /permissions 才发）；等不到只转「未确认」脸并保留按钮，⛔ 提前写 settled 账。
        const timer = window.setTimeout(() => {
          const hit = finishAck(e.approvalId!);
          if (hit) hit.settle.unknown(new Error(t('审批应答没有送达审批服务——超时后会自动拒绝。')));
        }, OC_REPLY_ACK_TIMEOUT_MS);
        awaitingAck.set(e.approvalId!, { settle, timer });
        void desktopInvoke('agent_oc_reply', {
          approvalId: e.approvalId,
          response: value,
          ...(e.ocSessionId ? { ocSessionId: e.ocSessionId } : {}),
        })
          .catch((err: unknown) => {
            console.error('[oc 审批回执] agent_oc_reply 失败：', err);
            const hit = finishAck(e.approvalId!);
            if (!hit) return;
            if (shouldSwallowApprovalReplyError(err)) hit.settle.ok();
            else hit.settle.unknown(err);
          });
      },
    });
  });
}
