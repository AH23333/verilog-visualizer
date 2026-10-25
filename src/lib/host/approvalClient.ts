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
 */
import { t } from '../../i18n';
import { renderApprovalFacts, type ApprovalFacts } from '../../../shared/approvalFacts';
import { bridgeAgentApproval } from './desktop';

interface ApprovalEvent { approvalId: string, tool: string, facts?: unknown }

/** 宿主递来的事实＝系统边界外的东西：认形状，认不出来一律折成 `none`（卡照出，⛔ 一句假事实）。 */
function factsOf(ev: ApprovalEvent): ApprovalFacts {
  const f = ev.facts as Partial<ApprovalFacts> | undefined;
  if (!f || typeof f !== 'object') return { kind: 'none' };
  if (f.kind === 'writeTextFile') return { kind: 'writeTextFile', target: String(f.target ?? ''), bytes: Number(f.bytes ?? 0), overwrite: f.overwrite === true };
  if (f.kind === 'delete') return { kind: 'delete', target: String(f.target ?? '') };
  if (f.kind === 'importLegacy') return { kind: 'importLegacy', count: Number(f.count ?? 0), bytes: Number(f.bytes ?? 0), names: Array.isArray(f.names) ? f.names.map(String) : [] };
  return { kind: 'none' };
}
let installed = false;
let stack = 0;

function card(ev: ApprovalEvent): void {
  const host = document.createElement('div');
  host.setAttribute('data-vv-approval', ev.approvalId);
  host.style.cssText = "position:fixed;right:16px;z-index:" + (2300 + (++stack)) + ";bottom:" + (16 + (stack - 1) * 168) + "px;width:360px;max-width:92vw;background:#1f2430;color:#e8eaef;border:1px solid #f0a35e;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.55);padding:14px 16px;font:13px/1.6 system-ui,-apple-system,sans-serif";
  const title = document.createElement('div');
  title.style.cssText = "font-weight:700;margin:0 0 4px;color:#f0a35e";
  title.textContent = t('⚠ agent 请求执行：{tool}', { tool: ev.tool });
  const detail = document.createElement('div');
  detail.style.cssText = "margin:0 0 12px;white-space:pre-wrap;word-break:break-all";
  // 事实（宿主递）→ 句子（这张卡的 t()）：R224 之前这一行念的是宿主拼好的整句中文，
  // 切语言也不翻译，也正是 #143 剩下的那半颗。
  detail.textContent = renderApprovalFacts(factsOf(ev), t);
  const row = document.createElement('div');
  row.style.cssText = "display:flex;gap:10px;justify-content:flex-end";
  const mk = (label: string, ok: boolean, primary: boolean) => {
    const b = document.createElement('button');
    // R244/#153：钮的身份锚——活闸按 allow/deny 认钮，⛔ 按钮面文案
    b.setAttribute('data-vv-approval-btn', ok ? 'allow' : 'deny');
    b.textContent = label;
    b.style.cssText = "cursor:pointer;padding:5px 16px;border-radius:8px;font-weight:600;"
      + (primary ? 'border:none;background:' + (ok ? '#2f9e6e' : '#c0392b') + ';color:#fff'
        : 'border:1px solid #555c6b;background:transparent;color:#c8ccd6');
    b.addEventListener('click', () => {
      // 按下去＝这颗结算，卡立刻收（⛔ 等 RPC——回执慢半拍时防人手快把两颗钮都点掉）。
      host.remove();
      bridgeAgentApproval(ev.approvalId, ok).catch(() => { /* NOT_FOUND＝那颗已被超时结算，真话归账本 */ });
    });
    return b;
  };
  row.appendChild(mk(t('拒绝'), false, false));
  row.appendChild(mk(t('允许'), true, true));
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
    card(e);
  });
}
