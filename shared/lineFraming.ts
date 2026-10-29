/**
 * R270／#186：NDJSON 分帧的一颗主人（**字节**攒到 `0x0a` 才解码＋单行帽）。
 *
 * 为什么搬进 `shared/`：这颗规矩原来住在 `extension/src/mcpBridge.ts`，而扩展壳跑 agent 后端那条
 * （R344 前的那颗运行时档，已随用户硬尺②整颗摘除）也需要同一条规矩——那颗档的文件头明写「⛔ 依赖 vscode
 * （保持可被 Node 单测）」⇒ 从 mcpBridge import 会把 vscode 一起带进去。R344（用户硬尺②）把扩展侧
 * agent 运行时整颗摘除后，生产消费者只剩 `mcpBridge.ts`（外部 agent 经 MCP 桥接入那条＝硬尺①）——
 * 主人继续住 `shared/`：同一颗实现的规矩要保持「只有一颗实现」的形状，且 `byteUnits`／`tauriMirror`
 * 那族的钉照旧吃它（同 `shared/utf8Len.ts`／`shared/jsonc.ts` 那一族）。
 *
 * 坏的形状长什么样（R238／#170 的第一副脸・#185 的第二副・这一族的第三方向）：
 * 每来一块就 `chunk.toString('utf8')` 再拼字符串——一颗中文（3 字节）被两块写切开时两边各得一个
 * U+FFFD＝agent 交上来的中文正文被**静默改坏**，而那一枪照落盘、照记成功。
 * `byteUnits` ② 那把普查尺现在钉着三种字形：`+= X.toString('utf8')`／`process.stdin.setEncoding(`／
 * `.on('data' … .toString())`。
 *
 * ⚠ 桌面 Rust 的同一条规矩在 `src-tauri/src/mcpserver.rs::take_lines`，成对判据＝`tauriMirror` 那族。
 */

/** 单行硬帽（字节）＝两壳与那颗发进包里的桥三处同值，`byteUnits` ④ 钉着；那句拒单文案也同文。 */
export const MAX_LINE = 1024 * 1024;

/** `\n` 分帧＋溢出掐线：缓冲按**字节**攒，只对**完整的一行**解码。
 *  交回这一拍解出的完整行；`null`＝攒到两倍帽还没等到换行＝没有换行的巨物，调用方掐线并说一句。 */
export function frameLines(state: { pending: Buffer }, chunk: Buffer): string[] | null {
  const merged = state.pending.length === 0 ? chunk : Buffer.concat([state.pending, chunk]);
  const lines: string[] = [];
  let start = 0;
  for (;;) {
    const nl = merged.indexOf(0x0a, start);
    if (nl < 0) break;
    lines.push(merged.subarray(start, nl).toString('utf8'));
    start = nl + 1;
  }
  state.pending = merged.subarray(start);
  if (state.pending.byteLength > MAX_LINE * 2) return null;
  return lines;
}
