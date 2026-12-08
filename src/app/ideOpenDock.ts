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
    const d = ev.data as { vvh?: string; op?: string; kind?: string; src?: unknown; docName?: unknown; focus?: unknown } | undefined;
    if (!d) return;
    // canvas 支：src＝根相对编译域源档；name 同串（Home/IdeShell 的既有惯例＝全路径当名）
    if (d.vvh === 'push' && d.op === 'ideOpen' && d.kind === 'canvas' && typeof d.src === 'string') {
      requestIdeOpen({
        kind: 'canvas', src: d.src, name: d.src,
        // AI compile.compileAndShow 后台换图：⛔ 抢焦点。只在宿主明说 false 时带字段，
        // 既有推送（无 focus）保持旧语义，测试与旧宿主逐字兼容。
        ...(d.focus === false ? { focus: false } : {}),
      });
      return;
    }
    if (d.vvh === 'doc' && d.op === 'init' && typeof d.docName === 'string' && d.docName) {
      // 宿主 init 只是「这份文档的正文来了」，不是人点的开档：focus:false＋fromHostInit。
      // 旧形每次 init 都请求 openDoc → 拨新 nonce → DocPanel 再发 bridgeOpenDoc → 又收 init，
      // 形成刷屏环（真机：新建 .djs 后焦点被拽住、点 X 关掉又被下一拍 init 重开）。
      requestIdeOpen({ kind: 'doc', path: d.docName, name: d.docName, focus: false, fromHostInit: true });
    }
  });
}

/** 台架清场（⛔ 生产路径不调——与 toolRegistry 的 __resetOutsideSessionForTest 同族）。 */
export function __resetIdeOpenIngressForTest(): void { installed = false; }
