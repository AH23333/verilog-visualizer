/**
 * R422 壳级瞬时提示（toast）：给"命令没人接""保存不成"这类需要**明确出声**的反馈用
 *   （缺陷原形＝requestCanvasCmd 无人订阅时静默失败——⛔ 无声失败回到 #15 那族）。
 * 纯 DOM 单例（与 statusDock/approvalClient 同族纪律：⛔ React state 往返、⛔ 常驻噪音——
 *   自动 6s 退场、点击即关）；颜色全走 --ide-* 令牌带回落（画布/文档页无这些变量时不吃裸色）。
 */
let el: HTMLDivElement | null = null;
let timer = 0;

function hide(): void {
  if (el) el.style.display = 'none';
}

export function showNotice(text: string): void {
  if (typeof document === 'undefined') return;
  if (!el) {
    el = document.createElement('div');
    el.setAttribute('data-vv-notice', '');
    el.setAttribute('role', 'status');
    el.style.cssText =
      'position:fixed;right:16px;bottom:34px;z-index:41000;max-width:420px;padding:8px 12px;' +
      'border-radius:5px;cursor:pointer;white-space:pre-line;' +
      'font:12px/1.5 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif;' +
      'color:var(--ide-chrome-fg,#d8dee9);background:var(--ide-chrome,#12151c);' +
      'border:1px solid var(--ide-border,#2c313c);box-shadow:0 6px 24px rgba(0,0,0,.45);';
    el.addEventListener('click', hide);
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.style.display = 'block';
  window.clearTimeout(timer);
  timer = window.setTimeout(hide, 6000);
}
