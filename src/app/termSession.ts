/**
 * P5-7 集成终端的前端纯逻辑面（⛔ React/xterm/桥依赖，node 单测直跑）。
 *
 * 编码面：stdin/stdout 在线上是 base64（控制字符/二进制同台——桥注）。UTF-8 多字节字符
 * 可能**跨切片断开**（环缓冲按字节切）——一次性 decode 会把断点炸成替代符再拼不回，所以
 * 输出解码走**流式** TextDecoder（makeSliceDecoder：跨片状态在 decoder 里，⛔ 每片新起一颗）。
 * 事件面：`{vvh:'push',op:'term-data',id,seq}`＝新数据信号（字节本体 read 领——⛔ 轮询）；
 * `{vvh:'push',op:'term-exit',id,exitCode}`＝生死面。过滤形状与 fsChanged/bindingsChanged 同族。
 */

/** UTF-8 → base64（写 stdin 的编码——⛔ btoa 裸喂〔>U+00FF 直接 InvalidCharacterError〕）。 */
export function b64encodeUtf8(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  const CHUNK = 0x8000;   // String.fromCharCode 展开参数上限兜（大粘贴⛔ 栈炸）
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

/** base64 → 字节（atob 逐码元——base64 解码产物恒 ≤0xFF）。 */
export function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** 一次性 decode（测试面与「整片完整」场景——跨片断字会成替代符，生产路径走 makeSliceDecoder）。 */
export function b64decodeUtf8(b64: string): string {
  return new TextDecoder('utf-8').decode(b64ToBytes(b64));
}

/** 流式 UTF-8 解码器（跨切片断字在内部拼回——会话级一颗，⛔ 每片新起）。 */
export function makeSliceDecoder(): { push(b64: string): string; flush(): string } {
  const dec = new TextDecoder('utf-8');
  return {
    push: (b64) => dec.decode(b64ToBytes(b64), { stream: true }),
    flush: () => dec.decode(),
  };
}

/** term-data 推送（只发信号：seq＝read 的起点提示；字节本体 ⛔ 跟事件走）。
 *  `suppressed`＝这颗之前**被宿主合并掉的推送次数**（50ms 窗至多一颗真发——数据本体零丢，
 *  合并 ≠ 丢失；真丢行走 read 回包的 `lost` 洞那条链〔lostNoteText〕，措辞两条线 ⛔ 混）。 */
export interface TermDataPush { op: 'term-data'; id: number; seq: number; suppressed: number }
/** term-exit 推送。 */
export interface TermExitPush { op: 'term-exit'; id: number; exitCode: number }

/** 事件过滤（⛔ 别的 push 误收——vvh/op/id/seq 四件套不齐＝null；suppressed 缺/负/非数＝0〔老宿主不带的兼容〕）。 */
export function asTermDataPush(d: unknown): TermDataPush | null {
  const o = d as { vvh?: string; op?: string; id?: unknown; seq?: unknown; suppressed?: unknown } | null;
  if (!o || o.vvh !== 'push' || o.op !== 'term-data') return null;
  if (typeof o.id !== 'number' || typeof o.seq !== 'number') return null;
  const sup = typeof o.suppressed === 'number' && Number.isFinite(o.suppressed) && o.suppressed > 0 ? Math.floor(o.suppressed) : 0;
  return { op: 'term-data', id: o.id, seq: o.seq, suppressed: sup };
}
/** 事件过滤（exitCode 缺＝-1〔宿主恒带，缺了照实记 -1 ⛔ 编 0〕）。 */
export function asTermExitPush(d: unknown): TermExitPush | null {
  const o = d as { vvh?: string; op?: string; id?: unknown; exitCode?: unknown } | null;
  if (!o || o.vvh !== 'push' || o.op !== 'term-exit') return null;
  return typeof o.id === 'number' ? { op: 'term-exit', id: o.id, exitCode: typeof o.exitCode === 'number' ? o.exitCode : -1 } : null;
}

/** 背压丢失提示行（lost＝环缓冲顶掉的 seq 区间——照实说破，⛔ 装没丢）。 */
export function lostNoteText(lost: { from: number; to: number }): string {
  return `\r\n[输出有缺口：seq ${lost.from}–${lost.to} 被环缓冲顶掉（背压）]\r\n`;
}

/** 中断键判（xterm attachCustomKeyEventHandler 的判定纯算子——⛔ 组件里再写第二份）。
 *  只认**裸 Ctrl+C 的 keydown**（⛔ Shift/Alt/Meta 同台〔Ctrl+Shift+C＝VS Code 复制语义，让路〕、
 *  ⛔ repeat〔按住连发 ≠ 连发中断——一次按键照实一次〕、⛔ keypress/keyup）。
 *  有选中时的「复制优先」放行在消费方（那里才知道 selection）。 */
export function isInterruptKey(e: { type: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; metaKey: boolean; key: string; repeat: boolean }): boolean {
  return e.type === 'keydown' && !e.repeat && e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'c';
}

/** interrupt 应答 → 提示行。措辞钉死（term.rs 档头 L19-L23）：本机 ConPTY 不投递控制台控制事件
 *  〔**平台限制，⛔ 设计取舍**〕，interrupted 的真语义＝**前台进程树已终止**——⛔「已发送中断」族
 *  措辞、⛔ SIGINT 暗示、⛔ 承诺清理窗（被杀者没有清理窗：ping 不打印统计、npm 不收尾）。
 *  空枪（interrupted:false）照实念宿主 note——⛔ 装断到了什么。纯算子＝措辞单源。 */
export function interruptNoteText(r: { interrupted: boolean; killed?: number[]; note?: string }): string {
  if (r.interrupted) return '\r\n[已终止前台进程]\r\n';
  return `\r\n[${r.note ?? '前台没有进程在跑'}]\r\n`;
}
