// R502 A1：画布回执等待表（扩展壳）——sim.* 六颗的回程路（与桌面壳 src-tauri/src/canvas_ack.rs
// 同构；帽两壳同数由 tauriMirror ①-e11 钉）。
//
// 路线：toolsDomain 的 sim.* handler → `waitForCanvasAck(id)`（push **之前**——回执比注册
// 先到＝永远等不到）→ `pushToAllCanvases`（X24·20 号档：真广播——桌面 app.emit 同形）递
// `{vvh:'push', op:'canvasCmd', cmd, id, args}` →
// 画布执行完 `acquireVsCodeApi().postMessage` 回 `{vvh:'res', op:'canvasAck', id, ok, payload}`
// → extension.ts（panel 线）／customEditors.ts（doc 线）的递送分支 → 本表 `deliverCanvasAck`
// 按 id 配对唤醒等待者 → 到帽没人回＝ToolError TOOL_TIMEOUT（⛔ 永久挂骗调用方——
// R167d「人那边永久挂」那族的回执版）。
import { ToolError } from './toolRegistry';

/** 画布回执帽（毫秒）——桌面壳 canvas_ack.rs::CANVAS_ACK_TIMEOUT_MS 同数（tauriMirror ①-e11 钉）。
 *  超时臂必须吃它（⛔ 折回字面量＝常数成死码）。 */
export const ACK_TIMEOUT_MS = 5000;

/** UI-111：copyToSandbox 含“等待编译出图（画布预算 25s）＋收集＋落盘”，5s 帽会先报超时、
 *  后台却继续写。该工具单独用更长的端到端帽；与桌面 `COPY_ACK_TIMEOUT_MS` 同数。 */
export const COPY_ACK_TIMEOUT_MS = 30000;

/** 等到回执后的本体：信封三件套（vvh/op/id）剥掉——调用方只关心 ok 与 payload。 */
export interface CanvasAckBody {
  ok: boolean;
  payload: Record<string, unknown>;
}

interface Waiter {
  resolve: (ack: CanvasAckBody) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** 等待表：id → 等待者。递送一次即销账（⛔ 回执双花——同 id 第二发在 remove 后配不到对＝静默丢）。 */
const waiters = new Map<string, Waiter>();

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** 等待侧开桌。⚠ 调用次序是这颗表的正确性本体：`waitForCanvasAck` → push（见档头）。
 *  到帽没人回＝ToolError TOOL_TIMEOUT（调用方拿得到下落）；超时顺手销账（⛔ 僵尸等待者
 *  占位——下一轮同 id 的等待者会被旧条目挤掉）。 */
export function waitForCanvasAck(id: string, timeoutMs = ACK_TIMEOUT_MS): Promise<CanvasAckBody> {
  return new Promise<CanvasAckBody>((resolve, reject) => {
    const timer = setTimeout(() => {
      waiters.delete(id);
      reject(new ToolError('TOOL_TIMEOUT',
        `画布回执等待超时：${id} 在 ${timeoutMs}ms 内没等到回执（画布没开/不在点名那类？）`,
        '', '先确认画布开着（compile.compileAndShow 或打开 .djs 文档）；canvas 点名的类要与在屏画布一致'));
    }, timeoutMs);
    waiters.set(id, { resolve, timer });
  });
}

/** 递送侧：只认 `vvh='res'＋op='canvasAck'＋非空 string id`（别家 res 回包 ⛔ 误吞等待者）。
 *  无等待者/迟到的重复回执＝静默丢（false，⛔ throw——画布自发/重复的回执是正常噪声）。 */
export function deliverCanvasAck(msg: unknown): boolean {
  if (!isRecord(msg)) return false;
  if (msg.vvh !== 'res' || msg.op !== 'canvasAck') return false;
  const id = typeof msg.id === 'string' && msg.id.length > 0 ? msg.id : null;
  if (id === null) return false;   // 未点名的自报 ack：配不了对，静默丢
  const w = waiters.get(id);
  if (!w) return false;
  waiters.delete(id);   // 一次性：递送即销账（不能回执双花）
  clearTimeout(w.timer);
  w.resolve({ ok: msg.ok === true, payload: isRecord(msg.payload) ? msg.payload : {} });
  return true;
}
