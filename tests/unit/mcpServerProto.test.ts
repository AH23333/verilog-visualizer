// MCP 桥（mcp/mcp-server.cjs）stdio 协议负面路径直测——spawn 真桥、喂畸形信封，钉回包码与纪律文案。
// 覆盖缺口：smoke.cjs 只走开心路径且要活宿主（真机才跑得动）；D6①②/R267/越帽回话这些
// 负面路径自 2026-11-04 审计修落后零自动化复跑。本组用例全部在「碰命名管道之前」就被校验层
// 结算 ⇒ 纯本地可跑，⛔ 依赖活编辑器。
import { describe, it, expect } from 'vitest';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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

  it('⑧ 一路没换行且缓冲越两倍帽 → 回 -32600 说缓冲已清；下一行重新起头照常吃（滞流回话接线）', async () => {
    // ⚠ 两写必须分两拍：一拍全发＝stall 尾巴黏上 ping 行成一颗越帽巨行（走 overs 那支），钉不到 stalled 支。
    const stall = 'z'.repeat(1024 * 1024 * 2 + 16); // 越两倍帽、无换行——触发 stalled
    const child = spawn(process.execPath, [SERVER, '--project', PROJECT], { stdio: ['pipe', 'pipe', 'pipe'] });
    const replies: Reply[] = [];
    createInterface({ input: child.stdout }).on('line', (l) => { try { replies.push(JSON.parse(l)); } catch { /* 颗数断言自然红 */ } });
    try {
      child.stdin.write(stall);
      const t0 = Date.now();
      while (replies.length < 1) { if (Date.now() - t0 > 30000) throw new Error('stalled 支零回包'); await sleep(25); }
      expect(replies[0].error?.code).toBe(-32600);
      expect(replies[0].error?.message).toContain('缓冲');
      expect(replies[0].id).toBeNull();
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'ping' }) + '\n');
      const t1 = Date.now();
      while (replies.length < 2) { if (Date.now() - t1 > 30000) throw new Error('清空后 ping 行被连坐'); await sleep(25); }
      expect(replies[1]).toMatchObject({ id: 8, result: {} });   // 清空后下一行重新起头，⛔ 连坐
    } finally { child.kill(); }
  }, 90000);

  it('⑨ D3：客户端消失（stdout 断管）→ 桥干净 exit(0)，⛔ 未捕获 EPIPE 崩成 code=1', async () => {
    const child = spawn(process.execPath, [SERVER, '--project', PROJECT], { stdio: ['pipe', 'pipe', 'pipe'] });
    child.stdout.destroy();                              // 客户端那一头没了＝下一发回包必 EPIPE
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) + '\n');
    const code = await new Promise<number | null>((resolve) => {
      const timer = setTimeout(() => { child.kill(); resolve(-1); }, 20000);
      child.on('exit', (c) => { clearTimeout(timer); resolve(c); });
    });
    expect(code, '客户端消失应干净 exit(0)（MCP stdio 惯例）；崩成 code=1＝D3 回潮').toBe(0);
  }, 30000);

  it('⑩ 可选 method 未支持照 -32601 报（钉实现状：⛔ 静默吞掉；哪天补空清单＝这格刻意改钉）', async () => {
    // 现状契约：prompts/list、resources/list、logging/setLevel 都落到「方法不支持」——
    // 客户端按 JSON-RPC 惯例容错。本格钉的是「如实报错」这条底线，哪天要改支持＝显式改这格。
    const r = await talk([
      JSON.stringify({ jsonrpc: '2.0', id: 10, method: 'prompts/list', params: {} }),
      JSON.stringify({ jsonrpc: '2.0', id: 11, method: 'resources/list', params: {} }),
      JSON.stringify({ jsonrpc: '2.0', id: 12, method: 'logging/setLevel', params: { level: 'debug' } }),
    ], 3);
    for (const [i, id] of [[0, 10], [1, 11], [2, 12]] as const) {
      expect(r[i].id).toBe(id);
      expect(r[i].error?.code).toBe(-32601);
    }
  }, 60000);
});
