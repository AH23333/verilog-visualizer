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
import { bridgeAgentApproval, bridgeAgentApprovalChoice, desktopInvoke } from './desktop';

interface ApprovalEvent { approvalId: string, tool: string, facts?: unknown, outside?: string, choices?: string[], warn?: string, caller?: string }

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
  return { kind: 'none' };
}
let installed = false;
let ocInstalled = false;
let stack = 0;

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
 * 浮卡唯一真源：标题＋正文＋一组钮，按下去＝收卡＋回调（⛔ 等 RPC——回执慢半拍时防人手快点两钮）。
 * 两族调用方：MCP 桥审批（installApprovalDock，应答走 agentApproval RPC）与 opencode 审批
 * （installOcApprovalDock，应答走 agent_oc_reply command）——**同一张卡，两条应答路**。
 */
export function showApprovalCard(opts: { id: string; title: string; detail: string; buttons: ApprovalCardButton[]; onReply: (value: string) => void }): void {
  const host = document.createElement('div');
  host.setAttribute('data-vv-approval', opts.id);
  host.style.cssText = "position:fixed;right:16px;z-index:" + (2300 + (++stack)) + ";bottom:" + (16 + (stack - 1) * 168) + "px;width:360px;max-width:92vw;background:#1f2430;color:#e8eaef;border:1px solid #f0a35e;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.55);padding:14px 16px;font:13px/1.6 system-ui,-apple-system,sans-serif";
  const title = document.createElement('div');
  title.style.cssText = "font-weight:700;margin:0 0 4px;color:#f0a35e";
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
  for (const btn of opts.buttons) {
    const b = document.createElement('button');
    // R244/#153：钮的身份锚——活闸按 value 认钮，⛔ 按钮面文案
    b.setAttribute('data-vv-approval-btn', btn.value);
    b.textContent = btn.label;
    b.style.cssText = "cursor:pointer;padding:5px 16px;border-radius:8px;font-weight:600;"
      + (btn.primary ? 'border:none;background:#2f9e6e;color:#fff'
        : btn.value === 'deny' || btn.value === 'reject' ? 'border:none;background:#c0392b;color:#fff'
        : 'border:1px solid #555c6b;background:transparent;color:#c8ccd6');
    b.addEventListener('click', () => {
      if (settled) return; // 一颗卡只结一次（⛔ 手快把两颗钮都点掉＝一发审批两种结论）
      settled = true;
      host.remove();
      opts.onReply(btn.value);
    });
    row.appendChild(b);
  }
  host.appendChild(title);
  host.appendChild(detail);
  host.appendChild(row);
  document.body.appendChild(host);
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
    showApprovalCard({
      id: e.approvalId,
      title: t('⚠ agent 请求执行：{tool}', { tool: e.tool }),
      // 事实（宿主递）→ 句子（这张卡的 t()）：R224 之前这一行念的是宿主拼好的整句中文，
      // 切语言也不翻译，也正是 #143 剩下的那半颗。顺序＝人点头前要读到的三件事：谁在请求（本机信任域②）
      // → 为什么这一枪要人点头（工程外行）→ 降级警示 → 它要对什么动手（事实行）。
      detail: [callerLine, outsideLine, warnLine, rendered].filter(Boolean).join('\n'),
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
      onReply: (value) => {
        // 吞的只许 NOT_FOUND 那一族（已被超时/先前回执结算）；其余失败（桥死/面闸/兜底）⛔ 静默——
        // console 留痕（traceId 同族），否则人点了「允许」而桥线程干等 540s 才自己拒，
        // 这 9 分钟屏上一句真话都没有。
        const swallow = (err: unknown): void => {
          if (shouldSwallowApprovalReplyError(err)) return;
          console.error('[审批回执] 落地失败（卡已收、桥侧等超时自拒）：', err);
        };
        if (choices) {
          bridgeAgentApprovalChoice(e.approvalId, value).catch(swallow);
        } else {
          bridgeAgentApproval(e.approvalId, value === 'allow').catch(swallow);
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
      onReply: (value) => {
        // void 裸抛＝unhandled rejection 且屏上无声——command 失败（sidecar 死/管道断）要留痕
        // （已被 abort 收尸的尸卡点不动＝sidecar 那侧照实出 error 事件，这层只管 invoke 本身的死法）。
        void desktopInvoke('agent_oc_reply', { approvalId: e.approvalId, response: value })
          .catch((err: unknown) => { console.error('[oc 审批回执] agent_oc_reply 失败：', err); });
      },
    });
  });
}
