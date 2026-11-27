/**
 * 桌面宿主开格推送 → ideBus：compile.compileAndShow 的 canvas 与 MCP host.openDoc 的 doc init。
 * host.openDoc 绕过 IdeShell 的开档函数，doc init 必须折回同一总线，页签 params.path/title 才跟着当前文档走。
 * 纯订阅转发（⛔ React state 往返）、模块加载即装、幂等只装一次；收端只有 ideBus 一颗。
 */
import { requestIdeOpen } from './ideBus';

let installed = false;
/** 挂 host 推送 → 应用内打开的入口（desktop.ts 尾部自装一颗；host 参数只给台架注入用）。 */
export function installIdeOpenIngress(host?: Pick<Window, 'addEventListener'>): void {
  const w = host ?? (typeof window !== 'undefined' ? window : undefined);
  if (installed || !w) return;
  installed = true;
  w.addEventListener('message', (ev: MessageEvent) => {
    const d = ev.data as { vvh?: string; op?: string; kind?: string; src?: unknown; docName?: unknown } | undefined;
    if (!d) return;
    // canvas 支：src＝根相对编译域源档；name 同串（Home/IdeShell 的既有惯例＝全路径当名）
    if (d.vvh === 'push' && d.op === 'ideOpen' && d.kind === 'canvas' && typeof d.src === 'string') {
      requestIdeOpen({ kind: 'canvas', src: d.src, name: d.src });
      return;
    }
    if (d.vvh === 'doc' && d.op === 'init' && typeof d.docName === 'string' && d.docName) {
      requestIdeOpen({ kind: 'doc', path: d.docName, name: d.docName });
    }
  });
}

/** 台架清场（⛔ 生产路径不调——与 toolRegistry 的 __resetOutsideSessionForTest 同族）。 */
export function __resetIdeOpenIngressForTest(): void { installed = false; }
