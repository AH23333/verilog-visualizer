// MCP 桥（mcp/mcp-server.cjs）stdio 协议负面路径直测——spawn 真桥、喂畸形信封，钉回包码与纪律文案。
// 覆盖缺口：smoke.cjs 只走开心路径且要活宿主（真机才跑得动）；D6①②/R267/越帽回话这些
// 负面路径自 2026-11-04 审计修落后零自动化复跑。本组用例全部在「碰命名管道之前」就被校验层
// 结算 ⇒ 纯本地可跑，⛔ 依赖活编辑器。
import { describe, it, expect } from 'vitest';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const SERVER = join(__dirname, '..', '..', 'mcp', 'mcp-server.cjs');
const PROJECT = __dirname; // 任意目录即可——负面路径在碰管道前结算

type Reply = { id: unknown; error?: { code: number; message: string }; result?: unknown };

/** spawn 一颗真桥，按序喂入入行（字符串原样写，⛔ 自动补 JSON），收齐 expectCount 颗回包即交账。 */
function talk(lines: string[], expectCount: number, timeoutMs = 20000): Promise<Reply[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVER, '--project', PROJECT], { stdio: ['pipe', 'pipe', 'pipe'] });
    const out: Reply[] = [];
    const rl = createInterface({ input: child.stdout });
    rl.on('line', (l) => {
      try { out.push(JSON.parse(l)); } catch { /* 桥只该吐 JSON；非 JSON 行让颗数对不上自然超时红 */ }
      if (out.length >= expectCount) { rl.close(); child.kill(); resolve(out); }
    });
    child.on('error', reject);
    child.on('exit', () => { if (out.length >= expectCount) resolve(out); });
    for (const l of lines) child.stdin.write(l + '\n');
    setTimeout(() => { rl.close(); child.kill(); reject(new Error(`只收到 ${out.length}/${expectCount} 颗回包：` + JSON.stringify(out))); }, timeoutMs);
  });
}

describe('MCP 桥 stdio 负面路径（JSON-RPC §5 纪律，2026-11-04 审计落锤后首套自动化复跑）', () => {
  it('① initialize/ping 开心两枪仍通（负面对照组——桥活着且形状齐）', async () => {
    const r = await talk([
      JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }),
    ], 2);
    expect((r[0].result as { serverInfo?: { name?: string } }).serverInfo?.name).toBe('verilog-visualizer');
    expect(r[1].result).toEqual({});
  });

  it('② 整行不是合法 JSON → -32700 且 id:null（R267：旧形静默吞枪＝客户端干等）', async () => {
    const r = await talk(['{oops 这不是 json'], 1);
    expect(r[0].error?.code).toBe(-32700);
    expect(r[0].id).toBeNull();
    expect(r[0].error?.message).toContain('合法');
  });

  it('③ 合法 JSON 但不是 Request（缺 method 字符串）→ -32600，id 能归属就归属', async () => {
    const r = await talk([JSON.stringify({ jsonrpc: '2.0', id: 12 })], 1);
    expect(r[0].error?.code).toBe(-32600);
    expect(r[0].id).toBe(12); // 旧形误诊成 -32601「方法不支持：undefined」
  });

  it('④ tools/call 无 id → -32600 且没执行（D6①：它不是通知——通知住 notifications/*）', async () => {
    const r = await talk([JSON.stringify({ jsonrpc: '2.0', method: 'tools/call', params: { name: 'sys.ping' } })], 1);
    expect(r[0].error?.code).toBe(-32600);
    expect(r[0].id).toBeNull();
    expect(r[0].error?.message).toContain('没执行');
  });

  it('⑤ tools/call 的 params.name 非字符串 → -32602（D6②：⛔ 把 "undefined" 当工具名送下游）', async () => {
    const r = await talk([
      JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 123 } }),
      JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: {} }),
    ], 2);
    expect(r[0].error?.code).toBe(-32602);
    expect(r[0].id).toBe(3);
    expect(r[1].error?.code).toBe(-32602);
    expect(r[1].id).toBe(4);
  });

  it('⑥ 单行越 MAX_LINE 帽 → 立刻 -32600 回话（⛔ 让客户端干等到自己的超时）', async () => {
    const big = 'x'.repeat(1024 * 1024 + 16); // 与 MAX_LINE 同值字面量——桥的帽
    const r = await talk([big], 1);
    expect(r[0].error?.code).toBe(-32600);
    expect(r[0].error?.message).toContain('丢下');
  }, 30000);

  it('⑦ 不识别的 method 带 id → -32601；notifications/* 一律零回包（判据＝只来 1 颗）', async () => {
    const r = await talk([
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'nope/method' }),
    ], 1);
    expect(r[0].id).toBe(7);
    expect(r[0].error?.code).toBe(-32601);
  });
});
