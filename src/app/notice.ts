/**
 * R422 壳级瞬时提示（toast）渲染层 · R424／批次① 收编：状态机搬进 noticeService.ts
 *   （队列多颗不互吞、同文案重入重计时、severity、句柄可撤销——与 quickInput 同调用范式），
 *   这颗文件只剩**纯 DOM 订阅渲染**（与 statusDock/approvalClient 同族纪律：⛔ React state 往返）。
 * 缺陷原形不变＝requestCanvasCmd 无人订阅时静默失败（⛔ 无声失败回到 #15 那族）；
 * 颜色全走 --ide-* 令牌带回落（画布/文档页无这些变量时不吃裸色）。
 * 调用方照旧 `import { showNotice } from './notice'`（旧签名兼容——第二参可选）。
 */
import {
  showNotice as showNoticeSvc, dismissNotice, getActiveNotices, subscribeNotices,
  holdNotice, releaseNotice,
  type NoticeOptions,
} from './noticeService';
import { t } from '../i18n';   // §2.3 第二梯队：notice ingress 的句子归这里（宿主只递数据，#143 纪律）

export { showNoticeSvc as showNotice, dismissNotice };
export type { NoticeOptions };

/* ── §2.3 第二梯队（工程外三档·权限对齐批）：宿主推送的 toast 入口 ─────────────────
 * 桌面壳的 executeTool outsideProject 统一臂等价物：写面臂在工程外落笔成功 ⇒ Rust 侧
 * 全窗发 `{vvh:'push',op:'notice',kind:'outsideSuccess',tool,path}`（audit note 同枪另落），
 * 这里折成一句非阻塞 toast（扩展壳 executeTool 的 showInformationMessage 同位）。
 * 句子归这颗文件的 t()——宿主只递 tool/path 两颗数据（#143 纪律：⛔ Rust 拼人话）。 */
let ingressInstalled = false;
/** 挂 host 推送 → toast 的入口（desktop.ts 尾部自装一颗；每扇窗各挂各的＝与审批浮卡同一条全窗纪律）。 */
export function installNoticeIngress(): void {
  if (ingressInstalled || typeof window === 'undefined') return;
  ingressInstalled = true;
  window.addEventListener('message', (ev: MessageEvent) => {
    const d = ev.data as { vvh?: string; op?: string; kind?: string; tool?: string; path?: string } | undefined;
    if (!d || d.vvh !== 'push' || d.op !== 'notice') return;
    if (d.kind === 'outsideSuccess') {
      showNoticeSvc(t('API 工具「{id}」已在工程外执行：{path}', { id: String(d.tool ?? ''), path: String(d.path ?? '') }));
    }
  });
}

let root: HTMLDivElement | null = null;
const nodes = new Map<number, HTMLDivElement>();
/** R667tr：整沓 toast 出现前焦点在哪——键盘用户点「关闭」把最后一颗关掉后，焦点不能掉到 body。 */
let returnFocus: HTMLElement | null = null;

function focusAfterToastRemoval(remaining: ParentNode | null): void {
  const nextClose = remaining?.querySelector<HTMLElement>('[data-vv-notice-close]');
  if (nextClose) { nextClose.focus(); return; }
  if (returnFocus?.isConnected) returnFocus.focus();
  returnFocus = null;
}

function borderColor(severity: string): string {
  return severity === 'error' ? 'var(--ide-error,#f14c4c)'
    : severity === 'warn' ? 'var(--ide-warning,#cca700)'
      : 'var(--ide-border,#2c313c)';
}

function ensureRoot(): HTMLDivElement {
  if (root) return root;
  root = document.createElement('div');
  root.setAttribute('data-vv-notice-stack', '');
  // 批次③ a11y：持久 aria-live 活区（toast 结点的 role 是 insert 之后才挂的，单靠隐式 aria-live
  // 在部分读屏里不播报——容器常驻 polite 兜底；VS Code 通知同款做法）。
  root.setAttribute('aria-live', 'polite');
  root.style.cssText =
    'position:fixed;right:16px;bottom:34px;z-index:41000;display:flex;flex-direction:column;' +
    'align-items:flex-end;gap:6px;pointer-events:none;max-width:calc(100vw - 32px);' +
    // R869：矮窗多颗长通知把栈顶顶出视口（320×360 十颗实测栈 y−88，前两颗全在屏外）。
    // 栈按视口留 8px 头收高，超出自身滚；sync 里新结点进来时贴底，最新一颗始终可见。
    'max-height:calc(100vh - 42px);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;';
  document.body.appendChild(root);
  const box = root;
  // R869：栈自身 pointer-events:none（空隙仍可点穿画布），滚轮得由栈代转；挂 document 捕获段，
  // 目标落在任意结点内都算（root 捕获段实测收不到真实滚轮）。栈没超高时放行，页面滚动照旧。
  document.addEventListener('wheel', (ev) => {
    const el = ev.target instanceof Element ? ev.target : null;
    if (!el?.closest('[data-vv-notice]')) return;
    if (box.scrollHeight <= box.clientHeight + 1) return;
    ev.preventDefault();
    box.scrollTop += ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
  }, { passive: false, capture: true });
  return box;
}

/** 快照 → DOM 逐 id 对齐（同 id 只换文案/样式，⛔ 整栈重挂）。 */
function sync(): void {
  if (typeof document === 'undefined') return;
  const items = getActiveNotices();
  if (!items.length) {
    // R667tr：旧形只把栈 display:none，结点/焦点全留在里面——关掉最后一颗后焦点还挂在
    // 已隐身的关闭钮上。清栈并还焦。
    const hadFocus = [...nodes.values()].some((n) => n.contains(document.activeElement));
    for (const [id, node] of nodes) { node.remove(); nodes.delete(id); }
    if (root) root.style.display = 'none';
    if (hadFocus) focusAfterToastRemoval(null);
    returnFocus = null;
    return;
  }
  const box = ensureRoot();
  box.style.display = 'flex';
  if (!nodes.size) {
    const active = document.activeElement;
    returnFocus = active instanceof HTMLElement && active !== document.body ? active : null;
  }
  const alive = new Set<number>();
  let added = false;
  for (const it of items) {
    alive.add(it.id);
    let node = nodes.get(it.id);
    if (!node) {
      node = document.createElement('div');
      node.setAttribute('data-vv-notice', '');
      node.style.cssText =
        'max-width:min(420px,calc(100vw - 32px));padding:8px 12px;border-radius:5px;cursor:pointer;white-space:pre-line;overflow-wrap:anywhere;' +
        'pointer-events:auto;' +
        'font:12px/1.5 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif;' +
        'color:var(--ide-chrome-fg,#d8dee9);background:var(--ide-chrome,#12151c);' +
        'box-shadow:0 6px 24px rgba(0,0,0,.45);';
      const id = it.id;
      const el = node;
      node.addEventListener('click', () => { dismissNotice(id); });
      // R667tk：句子还在读/焦点还在上面时⛔ 让计时把它抽走——悬停与焦点进入都暂停，离开续跑。
      node.addEventListener('mouseenter', () => { holdNotice(id); });
      node.addEventListener('mouseleave', () => { releaseNotice(id); });
      node.addEventListener('focusin', () => { holdNotice(id); });
      node.addEventListener('focusout', (ev) => {
        const next = (ev as FocusEvent).relatedTarget as Node | null;
        if (!next || !el.contains(next)) releaseNotice(id);
      });
      box.appendChild(node);
      nodes.set(it.id, node);
      added = true;
    }
    node.setAttribute('role', it.severity === 'error' ? 'alert' : 'status');
    // 批次⑤：文案+可选动作钮（SandboxCanvas toast 收编形）。run 已带服务层守卫，点击＝run
    // 后 dismiss（VS Code 通知钮同款）。
    // R667tl：内件只在**本颗内容真变**时重挂——旧形每次 sync 都对全栈 replaceChildren：
    // 旁边来一颗新提示，键盘焦点正停在第一颗的「重试/关闭」上就被抽回 body（焦点丢失）。
    const sig = it.severity + '\u0000' + it.text + '\u0000' + (it.action?.label ?? '');
    if (node.getAttribute('data-vv-sig') !== sig) {
      node.setAttribute('data-vv-sig', sig);
      node.replaceChildren();
      const span = document.createElement('span');
      span.textContent = it.text;
      node.appendChild(span);
      if (it.action) {
        const btn = document.createElement('button');
        btn.setAttribute('data-vv-notice-action', '');
        btn.textContent = it.action.label;
        btn.style.cssText =
          'margin-left:10px;min-width:24px;min-height:24px;max-width:calc(100% - 70px);display:inline-flex;align-items:center;' +
          'justify-content:center;padding:4px 10px;box-sizing:border-box;border:none;border-radius:4px;cursor:pointer;' +
          'font:600 12px/1.4 inherit;color:var(--ide-button-fg,#fff);' +
          'background:var(--ide-button-bg,#0e639c);white-space:normal;overflow-wrap:anywhere;text-align:center;';
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();   // ⛔ 连带整颗的点击关
          it.action?.run();
          dismissNotice(it.id);
        });
        node.appendChild(btn);
      }
      // R667tj：整颗点击关只有鼠标可达——sticky 提示不借助鼠标就永远关不掉（键盘用户被钉在屏上）。
      // 补一颗原生关闭钮：Tab 可达、Enter/Space 触发，语义与整颗点击同一条 dismiss 臂。
      const close = document.createElement('button');
      close.type = 'button';
      close.setAttribute('data-vv-notice-close', '');
      close.setAttribute('aria-label', t('关闭通知'));
      close.textContent = '×';
      close.style.cssText =
        'margin-left:8px;min-width:24px;min-height:24px;display:inline-flex;align-items:center;' +
        'justify-content:center;padding:0;border:none;background:transparent;cursor:pointer;' +
        'font:16px/1 inherit;color:inherit;opacity:.75;';
      close.addEventListener('click', (ev) => {
        ev.stopPropagation();   // ⛔ 连带整颗的点击关（一次点击只走一条臂）
        dismissNotice(it.id);
      });
      node.appendChild(close);
    }
    node.style.border = '1px solid ' + borderColor(it.severity);
  }
  // 新结点进来贴底：栈超高时默认停在最旧的顶部，最新一颗会被藏在滚动区下方。
  if (added) box.scrollTop = box.scrollHeight;
  let removedHadFocus = false;
  for (const [id, node] of nodes) {
    if (!alive.has(id)) {
      if (node.contains(document.activeElement)) removedHadFocus = true;
      node.remove();
      nodes.delete(id);
    }
  }
  if (removedHadFocus) focusAfterToastRemoval(alive.size ? box : null);
  if (!alive.size) returnFocus = null;
}

subscribeNotices(sync);
