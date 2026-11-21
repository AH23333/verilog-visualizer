/**
 * 桌面壳的 HITL 审批浮卡（R163-C）：agent 经桥打 requiresApproval 的写面时，桥线程把"要动哪颗、多大一段"
 * 递到**这一扇窗的屏幕上**等人点头——桌面壳⛔ VS Code 原生 modal，这就是那颗弹窗的替身。
 *
 * 为什么是纯 DOM⛔ React 组件：审批要**全窗可见**（agent 那轮跑着，用户可能已经把 ChatPanel 关了——
 * 挂在 React 树里＝挂在一棵可能不存在的树上）。由 desktop.ts 尾部自装（import 这颗桥的窗自动有卡），
 * DOM 注入式浮层＝与桌面输入框一族同一手法（桌面壳⛔ workbench，自己长一张脸）。
 *
 * 协议：收 {vvh:push,op:approval,event:{approvalId,tool,facts}}（approval.rs emit 全窗）；
 * 人按一颗钮 → bridgeAgentApproval(approvalId, approved) → 桥线程醒。回执 NOT_FOUND（那颗已超时/
 * 已答过）＝照常收卡——迟到的人为已结算的案再点一次⛔ 改变任何事，卡留着只会骗"还能点"。
 *
 * R224／#143 下半：事件体交的是**事实**（`shared/approvalFacts.ts` 那份名册折出）而⛔ 句子——
 * 旧版那句由 Rust `format!` 拼好中文再 emit，切英文不翻译，且漏了 `overwrite` 这颗（＝人不知道
 * 这次会不会盖档）。句子从此归这张卡自己的 `t()`。
 *
 * 多颗在途＝堆叠（一卡一座，z 递增）；fail-closed 底线在 Rust 侧（超时＝拒），这里⛔ 自设超时——
 * 人没看见＝桥那侧 540s 后自己拒，回执吃 NOT_FOUND 卡自收（同一颗真相两张脸）。
 *
 * Agent 地基线（批①）：卡面本体抽成 `showApprovalCard`（按钮组与应答回调参数化）——opencode 的
 * permission 问询（installOcApprovalDock）复用**同一张卡**，应答走它自己的 tauri command
 * （agent_oc_reply），⛔ 造第三套审批 UI（纪律：消费 MCP 修复线的浮卡，不另起炉灶）。
 */
import { t } from '../../i18n';
import { renderApprovalFacts, type ApprovalFacts } from '../../../shared/approvalFacts';
import { flatDiffLines, clipFlatDiff, type FlatDiffLine } from '../../app/diffReview';
import { pushOverlay, popOverlay, OVERLAY_LAYERS } from '../../app/overlayStack';
import { claimEsc, releaseEsc } from '../../app/keyboardGuards';   // R531·U13：Esc 台账（审批卡在场报到/退场销账）
import { bridgeAgentApproval, bridgeAgentApprovalChoice, desktopInvoke } from './desktop';
import { isSettled, markSettled } from './approvalSettledLedger';   // F17：结算账持久段（重载/逐出后桥侧重投⛔ 鬼卡）

interface ApprovalEvent { approvalId: string, tool: string, facts?: unknown, outside?: string, choices?: string[], warn?: string, caller?: string, diff?: unknown }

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
  if (diff.kind === 'capped') return t('改动超预览帽（单侧 200KB），未内嵌 diff——点头前自己开档核对');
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

// F9（15 号档甲·存档）：审批结算广播。流内指路线（AIPanel 那行「⚠ 等待审批：…——审批浮卡在
// 屏幕右下角。」落盘存档）的回收真源——settle.ok（应答回执落地）那一刻广播 {approvalId,
// response}，订阅方（AIPanel）把指路线翻成已应答脸。fail 不广播：卡转失败脸、桥侧等超时自拒
// ——对那颗审批「还在等」仍是真话，⛔ 提前翻脸。⛔ 这里自己碰流内内容（浮卡归浮卡，流归流）。
export interface ApprovalSettledInfo { approvalId: string; response: string }
type SettledSub = (info: ApprovalSettledInfo) => void;
const settledSubs = new Set<SettledSub>();
/** 订阅审批结算（返回退订函数）。fire 点＝showApprovalCard 的 settle.ok（应答回执落地那一刻）。 */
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

/** 浮卡钮的描述（value＝应答回传的原子；活闸按它认钮——⛔ 按钮面文案）。 */
export interface ApprovalCardButton {
  value: string;
  label: string;
  primary?: boolean;
}

/**
 * R491 §8.4-3：审批卡的 diff 预览块（＋/− 染色行＋帽内明示＋展开回路）。
 *  数据＝diffOf 折出的正常态（old/new 双串）；渲染帽＝APPROVAL_DIFF_RENDER_CAP（呈现不全必明示）；
 *  行文＝textContent（⛔ innerHTML：内容是 agent 递来的文件文）。
 */
function buildDiffBlock(diff: DiffPreview): HTMLElement | null {
  if (diff.kind !== 'diff') return null;
  const lines = flatDiffLines(diff.old, diff.new);
  const add = lines.filter((l) => l.op === 'add').length;
  const del = lines.filter((l) => l.op === 'del').length;
  const wrap = document.createElement('div');
  wrap.setAttribute('data-vv-approval-diff', '1');
  wrap.style.cssText = 'margin:0 0 12px;border:1px solid #2c3444;border-radius:8px;background:#141821;padding:8px 10px';
  const capLine = document.createElement('div');
  capLine.style.cssText = 'margin:0 0 6px;color:#9aa4b2;font-weight:600';
  capLine.textContent = t('改动预览（{add} 行新增、{del} 行删除）', { add, del });
  const box = document.createElement('div');
  box.style.cssText = 'max-height:220px;overflow:auto;white-space:pre;font:12px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace';
  const appendLines = (shown: FlatDiffLine[]): void => {
    for (const l of shown) {
      const row = document.createElement('div');
      row.textContent = (l.op === 'add' ? '+ ' : l.op === 'del' ? '- ' : '  ') + l.text;
      row.style.color = l.op === 'add' ? '#2f9e6e' : l.op === 'del' ? '#e05d5d' : '#c8ccd6';
      box.appendChild(row);
    }
  };
  const clip = clipFlatDiff(lines);
  wrap.appendChild(capLine);
  wrap.appendChild(box);
  if (!clip) {
    appendLines(lines);
    return wrap;
  }
  // 折起态＝帽内行＋「另有 N 行未显示」明示＋展开钮（呈现不全的审批失效——安全线在案）；
  // 展开后给收起回路（aria-expanded 真态——more 钮同款）。
  const more = document.createElement('button');
  more.type = 'button';
  more.setAttribute('data-vv-approval-diff-more', '1');
  more.style.cssText = 'display:block;margin:6px 0 0;padding:0;border:none;background:none;color:#7db4ff;cursor:pointer;font:inherit;text-decoration:underline';
  let open = false;
  const setOpen = (o: boolean): void => {
    open = o;
    box.textContent = '';
    appendLines(open ? lines : clip.lines);
    more.textContent = open ? t('（收起）') : t('…另有 {n} 行未显示——展开 diff', { n: clip.hidden });
    more.setAttribute('aria-expanded', String(open));
  };
  more.addEventListener('click', () => setOpen(!open));
  wrap.appendChild(more);
  setOpen(false);
  return wrap;
}

/** R497 P0-2（wb34）：应答回调的结算句柄——ok()＝回执落地（或 NOT_FOUND 已被结算）收卡；
 *  fail(err)＝其余失败，原卡位转失败脸（⛔ 静默：人点了「允许」而桥侧干等 540s 才自拒）。 */
export interface ApprovalReplySettle {
  ok(): void;
  fail(err: unknown): void;
}

export interface ApprovalCardOpts {
  id: string;
  title: string;
  detail: string;
  buttons: ApprovalCardButton[];
  onReply: (value: string, settle: ApprovalReplySettle) => void;
  diff?: DiffPreview;
}

/** 可见审批卡（DOM 现查——堆叠定位/帽/排队放行都按它，⛔ 再立计数器第二份账）。 */
function visibleApprovalCards(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-vv-approval]'));
}

/** 堆叠帽（wb34 P1#4）：视口装得下的卡数现算——第 N+1 张 ⛔ 滑出视口，超帽进排队。 */
function approvalStackCap(): number {
  return Math.max(2, Math.floor((window.innerHeight - 48) / 168));
}

/** 超帽的卡在等（showApprovalCard 收进，收卡/转脸后 pumpWaitingQueue 放行）。 */
const waitingQueue: ApprovalCardOpts[] = [];
let queueBadge: HTMLElement | null = null;

/** 排队徽（超帽卡数明示——⛔ 静默排队：人不知道还有卡等着）。 */
function refreshQueueBadge(visibleCount: number): void {
  if (waitingQueue.length === 0) { queueBadge?.remove(); queueBadge = null; return; }
  if (!queueBadge) {
    queueBadge = document.createElement('div');
    queueBadge.setAttribute('data-vv-approval-queue', '1');
    queueBadge.style.cssText = 'position:fixed;right:16px;width:360px;max-width:92vw;box-sizing:border-box;padding:6px 12px;text-align:center;border-radius:8px;font:12px/1.4 system-ui,-apple-system,sans-serif;pointer-events:none;z-index:' + OVERLAY_LAYERS.approval + ';background:var(--ide-chrome,#1f2430);color:var(--ide-chrome-muted,#9aa4b2);border:1px solid var(--ide-border,#2c3444)';
    document.body.appendChild(queueBadge);
  }
  queueBadge.textContent = t('还有 {n} 张审批排队中', { n: waitingQueue.length });
  queueBadge.style.bottom = (16 + visibleCount * 168) + 'px';
}

/** 堆叠重排（wb34 P1#4）：按可见卡数组定位——旧 stack 计数只增不减，收卡后留缺口、后卡永不回落。 */
function relayoutApprovals(): void {
  const cards = visibleApprovalCards();
  cards.forEach((el, i) => { el.style.bottom = (16 + i * 168) + 'px'; });
  refreshQueueBadge(cards.length);
}

/** 收卡/转脸后放行排队（有空位才放——帽恒成立）。 */
function pumpWaitingQueue(): void {
  while (waitingQueue.length > 0 && visibleApprovalCards().length < approvalStackCap()) {
    mountApprovalCard(waitingQueue.shift()!);
  }
  relayoutApprovals();
}

/**
 * 浮卡唯一真源：标题＋正文＋一组钮。按下去＝钮全灭＋应答发出——**卡不收**：回执落地（settle.ok）
 * 才收；其余失败＝原卡位转失败脸（settle.fail，R497 P0-2／wb34：旧形点钮即收卡＋console 兜底＝
 * 人点了「允许」而桥死，屏上 9 分钟零真话）。钮全灭防手快点两钮（旧形靠收卡防，同目的不同手法）。
 * 两族调用方：MCP 桥审批（installApprovalDock，应答走 agentApproval RPC）与 opencode 审批
 * （installOcApprovalDock，应答走 agent_oc_reply command）——**同一张卡，两条应答路**。
 */
export function showApprovalCard(opts: ApprovalCardOpts): void {
  // 堆叠帽（wb34 P1#4）：视口装不下的进排队（可见卡收一张放一张）——⛔ 第 N+1 张滑出视口。
  if (visibleApprovalCards().length >= approvalStackCap()) {
    waitingQueue.push(opts);
    relayoutApprovals();
    return;
  }
  mountApprovalCard(opts);
  relayoutApprovals();
}

/** 真挂卡（showApprovalCard 只管帽与排队，这颗管卡面本体与键盘路径）。 */
function mountApprovalCard(opts: ApprovalCardOpts): void {
  const host = document.createElement('div');
  host.setAttribute('data-vv-approval', opts.id);
  // R497 P0-2/P1#2（wb34）：键盘路径——role=dialog＋aria 标题；z 走浮层栈单账（⛔ 手写 2300+stack
  // 被 PartSearchDialog 3000/HomeLink 4000/dialogs 10000 压住）；令牌色带兜底（纯壳没令牌＝原色照旧）。
  host.setAttribute('role', 'dialog');
  host.setAttribute('aria-label', opts.title);
  host.tabIndex = -1;
  host.style.cssText = "position:fixed;right:16px;z-index:" + OVERLAY_LAYERS.approval + ";bottom:16px;width:360px;max-width:92vw;background:var(--ide-chrome,#1f2430);color:var(--ide-chrome-fg,#e8eaef);border:1px solid var(--ide-warning,#f0a35e);border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.55);padding:14px 16px;font:13px/1.6 system-ui,-apple-system,sans-serif";
  const title = document.createElement('div');
  title.style.cssText = "font-weight:700;margin:0 0 4px;color:var(--ide-warning,#f0a35e)";
  title.textContent = opts.title;
  const detail = document.createElement('div');
  detail.style.cssText = "margin:0 0 12px;white-space:pre-wrap;word-break:break-all";
  // 安全折展（在案纪律）：正文超帽＝露头＋「还有 N 字没显示」明示＋点开看全——
  // 折起那刻**绝不呈现得像「你已经看完了」**；展开后给收起回路。
  const collapsed = collapseDetail(opts.detail);
  if (collapsed) {
    const head = document.createElement('span');
    head.textContent = collapsed.head + '…';
    const tail = document.createElement('span');
    tail.style.cssText = "display:none";
    tail.textContent = opts.detail.slice(collapsed.head.length);
    const more = document.createElement('button');
    more.type = 'button';
    more.setAttribute('data-vv-approval-more', '1');
    more.style.cssText = "display:block;margin:2px 0 0;padding:0;border:none;background:none;color:#7db4ff;cursor:pointer;font:inherit;text-decoration:underline";
    const setOpen = (open: boolean): void => {
      tail.style.display = open ? '' : 'none';
      more.textContent = open ? t('（收起）') : t('…另有 {n} 字未显示——点开看全', { n: collapsed.hidden });
      more.setAttribute('aria-expanded', String(open));
    };
    more.setAttribute('aria-expanded', 'false');
    more.addEventListener('click', () => setOpen(tail.style.display === 'none'));
    setOpen(false);
    detail.appendChild(head);
    detail.appendChild(tail);
    detail.appendChild(more);
  } else {
    detail.textContent = opts.detail;
  }
  const row = document.createElement('div');
  row.style.cssText = "display:flex;gap:10px;justify-content:flex-end";
  let settled = false;
  let lastResponse = ''; // F9：本卡最后一次点钮的 response——settle.ok 广播带上（应答了什么）
  const btns: HTMLButtonElement[] = [];
  let primaryBtn: HTMLButtonElement | null = null;
  let denyBtn: HTMLButtonElement | null = null;
  let dismissBtn: HTMLButtonElement | null = null;
  // R497 P0-2（wb34）：结算句柄——成功收卡；失败原卡位转失败脸（console 留痕照旧：脸给人看，账给日志）。
  const settle: ApprovalReplySettle = {
    ok(): void {
      markSettled(opts.id);
      notifyApprovalSettled({ approvalId: opts.id, response: lastResponse }); // F9：应答落地＝指路线翻脸那拍
      popOverlay(opts.id);
      releaseEsc(opts.id); // R531·U13：卡退场＝Esc 台账销账（在场账与浮层路由账两本各销各的）
      host.remove();
      pumpWaitingQueue();
    },
    fail(err: unknown): void {
      console.error('[审批回执] 落地失败（原卡位已转失败脸，桥侧等超时自拒）：', err);
      markSettled(opts.id);
      dismissBtn = turnApprovalErrorFace(host, err, () => {
        popOverlay(opts.id);
        releaseEsc(opts.id); // R531·U13：失败脸「知道了」退场＝台账销账（ok 臂同款）
        host.remove();
        pumpWaitingQueue();
      });
      relayoutApprovals();
      pumpWaitingQueue();
    },
  };
  // Esc 路由目标（overlayStack 的 close）：待答卡＝拒绝（⛔ 拿允许当 Esc 默认）；失败脸在位＝知道了。
  const closeFromEsc = (): void => {
    if (settled) { dismissBtn?.click(); return; }
    (denyBtn ?? btns[0])?.click();
  };
  for (const btn of opts.buttons) {
    const b = document.createElement('button');
    // R244/#153：钮的身份锚——活闸按 value 认钮，⛔ 按钮面文案
    b.setAttribute('data-vv-approval-btn', btn.value);
    b.textContent = btn.label;
    b.style.cssText = "cursor:pointer;padding:5px 16px;border-radius:8px;font-weight:600;"
      + (btn.primary ? 'border:none;background:#2f9e6e;color:#fff'
        : btn.value === 'deny' || btn.value === 'reject' ? 'border:none;background:var(--ide-error,#c0392b);color:#fff'
        : 'border:1px solid var(--ide-border,#555c6b);background:transparent;color:var(--ide-chrome-fg,#c8ccd6)');
    if (btn.primary) primaryBtn = b;
    if (btn.value === 'deny' || btn.value === 'reject') denyBtn = b;
    btns.push(b);
    b.addEventListener('click', () => {
      if (settled) return; // 一颗卡只结一次（⛔ 手快把两颗钮都点掉＝一发审批两种结论）
      settled = true;
      lastResponse = btn.value; // F9：结算广播要带「人在浮卡点了什么」——settle.ok 那拍读它
      // R497 P0-2（wb34）：钮全灭但**卡不收**——回执落地（settle.ok）才收；失败原位转脸（settle.fail）。
      // 旧形点钮即收卡＋console 兜底＝人点了「允许」而桥死时，屏上 9 分钟一句真话都没有。
      for (const x of btns) x.disabled = true;
      row.style.opacity = '0.55';
      opts.onReply(btn.value, settle);
    });
    row.appendChild(b);
  }
  host.appendChild(title);
  host.appendChild(detail);
  // R491 §8.4-3：写前 diff 预览块（fs.writeTextFile）——人点头前先看到要改什么；只在正常态出场
  // （三态旗的诚实注已折进 detail）。
  const diffBlock = opts.diff ? buildDiffBlock(opts.diff) : null;
  if (diffBlock) host.appendChild(diffBlock);
  host.appendChild(row);
  // R497 P1#2（wb34）：键盘路径——Enter＝默认钮（主钮，焦点在卡面也生效）、Tab 圈内（卡就几颗
  // 钮——底/顶绕环）；Esc 归 overlayStack 路由器（closeFromEsc——含焦点才吃，非模态浮层⛔ 抢全局）。
  host.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !(ev.target instanceof HTMLButtonElement)) {
      ev.preventDefault();
      (primaryBtn ?? btns[0])?.click();
    } else if (ev.key === 'Tab') {
      const f = btns.filter((x) => !x.disabled);
      if (f.length === 0) return;
      if (ev.shiftKey && document.activeElement === f[0]) { ev.preventDefault(); f[f.length - 1].focus(); }
      else if (!ev.shiftKey && document.activeElement === f[f.length - 1]) { ev.preventDefault(); f[0].focus(); }
    }
  });
  document.body.appendChild(host);
  // R531·U13（16 号档 P3）：Esc 在场台账报到——审批卡在屏的期间「有 Esc 消费者在场」要在账上
  //  （zen 双击计票的让路面）；销账在两处退场点（settle.ok／失败脸 dismiss——与 popOverlay 同拍）。
  claimEsc(opts.id);
  pushOverlay({ id: opts.id, element: host, close: closeFromEsc });
  (primaryBtn ?? btns[0])?.focus(); // 初始焦点＝主钮（wb34 P1#2：键盘用户一 Tab 就到默认动作）
}

/**
 * R497 P0-2（wb34）：回执失败脸——原卡位转「落地失败」真话（带错误码），⛔ 点钮即收卡后只剩 console。
 *  返回「知道了」钮（closeFromEsc 的 Esc 路由消费它）。textContent 造（⛔ innerHTML——错误串来自桥侧）。
 */
function turnApprovalErrorFace(host: HTMLElement, err: unknown, onDismiss: () => void): HTMLButtonElement {
  const code = (err as { code?: string } | null)?.code;
  host.textContent = '';
  const title = document.createElement('div');
  title.style.cssText = 'font-weight:700;margin:0 0 4px;color:var(--ide-error,#e05d5d)';
  title.textContent = t('⚠ 审批回执失败');
  const body = document.createElement('div');
  body.style.cssText = 'margin:0 0 12px;white-space:pre-wrap;word-break:break-all';
  body.textContent = [
    t('应答没有送达桥侧——桥侧会在超时后自动拒绝（fail-closed）。'),
    code ? t('错误码：{code}', { code }) : err instanceof Error && err.message ? err.message : t('（无错误详情）'),
  ].join('\n');
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:10px;justify-content:flex-end';
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.setAttribute('data-vv-approval-btn', 'dismiss');
  dismiss.textContent = t('知道了');
  dismiss.style.cssText = 'cursor:pointer;padding:5px 16px;border-radius:8px;font-weight:600;border:1px solid var(--ide-border,#555c6b);background:transparent;color:var(--ide-chrome-fg,#c8ccd6)';
  dismiss.addEventListener('click', onDismiss);
  row.appendChild(dismiss);
  host.appendChild(title);
  host.appendChild(body);
  host.appendChild(row);
  return dismiss;
}

export function installApprovalDock(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('message', (ev: MessageEvent) => {
    const d = ev.data as { vvh?: string, op?: string, event?: ApprovalEvent } | undefined;
    if (!d || d.vvh !== 'push' || d.op !== 'approval' || !d.event) return;
    const e = d.event;
    if (typeof e.approvalId !== 'string' || !e.approvalId) return;
    if (document.querySelector('[data-vv-approval=' + JSON.stringify(e.approvalId) + ']')) return; // 重复事件⛔ 叠两张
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
    // R491 §8.4-3：写前 diff 预览（fs.writeTextFile）——事件体 diff 键四态；正常态出块（showApprovalCard），
    // 三态旗折诚实注进 detail（⛔ 静默——人不知道没看全就点头＝呈现不全的审批失效）。
    const diff = diffOf(e);
    const diffNoteLine = diff && diff.kind !== 'diff' ? diffNoteOf(diff) : '';
    showApprovalCard({
      id: e.approvalId,
      title: t('⚠ agent 请求执行：{tool}', { tool: e.tool }),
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
 * type=approval）→ **同一张浮卡**，应答走 `agent_oc_reply` tauri command（⛔ agentApproval RPC——
 * 那颗归 approval.rs 的 mcpserver 审批账，认不出 opencode 的 permissionId）。
 * 三钮照 opencode 应答枚举：reject（拒绝）／once（仅这次）／always（本会话不再问——opencode 按建议
 * pattern 记住，与 MCP 修复线「三档」的"自动审批"是同一族语义，落位由它那侧接管）。
 */
export function installOcApprovalDock(): void {
  if (ocInstalled || typeof window === 'undefined') return;
  ocInstalled = true;
  window.addEventListener('message', (ev: MessageEvent) => {
    const d = ev.data as { vvh?: string, op?: string, event?: { type?: string; approvalId?: string; tool?: string; title?: string; pattern?: string; facts?: unknown } } | undefined;
    if (!d || d.vvh !== 'push' || d.op !== 'agent' || !d.event || d.event.type !== 'approval') return;
    const e = d.event;
    if (typeof e.approvalId !== 'string' || !e.approvalId) return;
    const cardId = 'oc-' + e.approvalId;
    if (document.querySelector('[data-vv-approval=' + JSON.stringify(cardId) + ']')) return; // 重复事件⛔ 叠两张
    if (isSettled(cardId)) return; // 已结算的案重发⛔ 鬼卡（R497 P0-2／wb34 P1#5：答完还能再答；F17：账持久——重载/逐出后也拦得住）
    const facts = factsOf({ approvalId: e.approvalId, tool: e.tool ?? '', facts: e.facts });
    const rendered = renderApprovalFacts(facts, t);
    showApprovalCard({
      id: cardId,
      title: t('⚠ agent 请求执行：{tool}', { tool: e.tool ?? 'tool' }),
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
        void desktopInvoke('agent_oc_reply', { approvalId: e.approvalId, response: value })
          .then(() => settle.ok())
          .catch((err: unknown) => {
            console.error('[oc 审批回执] agent_oc_reply 失败：', err);
            settle.fail(err);
          });
      },
    });
  });
}
