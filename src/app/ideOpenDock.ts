/**
 * §2.3 第二梯队 13/13（compile.compileAndShow 的桌面效应缝）：宿主 ideOpen 推送 → ideBus 换格。
 *
 * 桌面壳 MCP 桥的 compile.compileAndShow 臂只有一发效应——`{vvh:'push',op:'ideOpen',kind:'canvas',src}`
 * （TauriHost::write_tool 那颗 emit）；垫片把 tauri 事件转成 window message 后由这里接管。
 * 与 notice.ts 的 installNoticeIngress 同族纪律：纯订阅转发（⛔ React state 往返）、模块加载即装、
 * 幂等只装一次；收端只有 ideBus 一颗（IdeShell 是它的唯一订阅者——这里⛔ import 任何壳文件，他线在途）。
 * 画布首帧自动编译属 CanvasApp 域（本模块只管把「打开这颗源」送到总线）。
 */
import { requestIdeOpen } from './ideBus';

let installed = false;
/** 挂 host 推送 → 应用内打开的入口（desktop.ts 尾部自装一颗；host 参数只给台架注入用）。 */
export function installIdeOpenIngress(host?: Pick<Window, 'addEventListener'>): void {
  const w = host ?? (typeof window !== 'undefined' ? window : undefined);
  if (installed || !w) return;
  installed = true;
  w.addEventListener('message', (ev: MessageEvent) => {
    const d = ev.data as { vvh?: string; op?: string; kind?: string; src?: unknown } | undefined;
    if (!d || d.vvh !== 'push' || d.op !== 'ideOpen') return;
    // canvas 支：src＝根相对编译域源档；name 同串（Home/IdeShell 的既有惯例＝全路径当名）
    if (d.kind === 'canvas' && typeof d.src === 'string') {
      requestIdeOpen({ kind: 'canvas', src: d.src, name: d.src });
    }
  });
}

/** 台架清场（⛔ 生产路径不调——与 toolRegistry 的 __resetOutsideSessionForTest 同族）。 */
export function __resetIdeOpenIngressForTest(): void { installed = false; }
