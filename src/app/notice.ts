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
  type NoticeOptions,
} from './noticeService';

export { showNoticeSvc as showNotice, dismissNotice };
export type { NoticeOptions };

let root: HTMLDivElement | null = null;
const nodes = new Map<number, HTMLDivElement>();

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
    'align-items:flex-end;gap:6px;pointer-events:none;';
  document.body.appendChild(root);
  return root;
}

/** 快照 → DOM 逐 id 对齐（同 id 只换文案/样式，⛔ 整栈重挂）。 */
function sync(): void {
  if (typeof document === 'undefined') return;
  const items = getActiveNotices();
  if (!items.length) {
    if (root) root.style.display = 'none';
    return;
  }
  const box = ensureRoot();
  box.style.display = 'flex';
  const alive = new Set<number>();
  for (const it of items) {
    alive.add(it.id);
    let node = nodes.get(it.id);
    if (!node) {
      node = document.createElement('div');
      node.setAttribute('data-vv-notice', '');
      node.style.cssText =
        'max-width:420px;padding:8px 12px;border-radius:5px;cursor:pointer;white-space:pre-line;' +
        'pointer-events:auto;' +
        'font:12px/1.5 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif;' +
        'color:var(--ide-chrome-fg,#d8dee9);background:var(--ide-chrome,#12151c);' +
        'box-shadow:0 6px 24px rgba(0,0,0,.45);';
      const id = it.id;
      node.addEventListener('click', () => { dismissNotice(id); });
      box.appendChild(node);
      nodes.set(it.id, node);
    }
    node.setAttribute('role', it.severity === 'error' ? 'alert' : 'status');
    node.textContent = it.text;
    node.style.border = '1px solid ' + borderColor(it.severity);
  }
  for (const [id, node] of nodes) {
    if (!alive.has(id)) { node.remove(); nodes.delete(id); }
  }
}

subscribeNotices(sync);
