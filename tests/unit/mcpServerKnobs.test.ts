// MCP 桥契约旋钮与自愈纪律直测（R208 超时/并发帽、D4 清单自愈、D5 hint 递送、D8 版本现读）：
// 全部架假下游（唯一工程根⇒唯一管名），打真桥真管道——这批纪律 2026-11-04 落锤后零自动化复跑。
import { describe, it, expect, afterEach } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { pipeNameFor } = require(join(__dirname, '..', '..', 'mcp', 'mcp-server.cjs')) as { pipeNameFor: (r: string) => string };
const SERVER = join(__dirname, '..', '..', 'mcp', 'mcp-server.cjs');
const ROOT_PKG = JSON.parse(readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8')) as { name: string; version: string };

const children: ChildProcess[] = [];
const servers: net.Server[] = [];
afterEach(() => { for (const c of children.splice(0)) c.kill(); for (const s of servers.splice(0)) s.close(); });

type Req = { id: number; tool: string; args: Record<string, unknown> };
type Reply = { id: unknown; result?: { content?: { text: string }[]; isError?: boolean }; error?: { code: number; message: string } };

interface Rig {
  replies: Reply[];
  send: (o: unknown) => void;
  downstream: Req[];                       // 下游实收的请求（按到达序）
  answer: (fn: (sock: net.Socket, req: Req) => void) => void;
  events: string[];                        // 时序账（req:tool / reply:id）
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitFor(cond: () => boolean, what: string, timeoutMs = 30000): Promise<void> {
  const t0 = Date.now();
  for (;;) { if (cond()) return; if (Date.now() - t0 > timeoutMs) throw new Error('等不到：' + what); await sleep(25); }
}

/** 起假下游＋真桥。handler＝每发下游请求的应答策略（不回＝吊住）。 */
function startRig(tag: string): Promise<Rig> {
  const project = join(__dirname, `vv-knob-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const pipe = pipeNameFor(project);
  const rig: Rig = { replies: [], send: () => {}, downstream: [], answer: () => {}, events: [] };
  let handler: (sock: net.Socket, req: Req) => void = () => { /* 缺省吊住 */ };
  rig.answer = (fn) => { handler = fn; };
  return new Promise((resolve, reject) => {
    const server = net.createServer((sock) => {
      let buf: Buffer = Buffer.alloc(0);
      sock.on('data', (d: Buffer) => {
        buf = Buffer.concat([buf, d]);
        const nl = buf.indexOf(0x0a);
        if (nl < 0) return;
        const req = JSON.parse(buf.subarray(0, nl).toString('utf8')) as Req;
        buf = buf.subarray(nl + 1);
        rig.downstream.push(req);
        rig.events.push(`req:${req.tool}`);
        handler(sock, req);
      });
      sock.on('error', () => { /* 桥断管不算故障 */ });
    });
    server.on('error', reject);
    servers.push(server);
    server.listen(pipe, () => {
      const child = spawn(process.execPath, [SERVER, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
      children.push(child);
      createInterface({ input: child.stdout }).on('line', (l) => {
        try { const m = JSON.parse(l) as Reply; rig.replies.push(m); rig.events.push(`reply:${String(m.id)}`); } catch { /* 颗数断言自然红 */ }
      });
      rig.send = (o) => child.stdin.write(JSON.stringify(o) + '\n');
      resolve(rig);
    });
  });
}
const okLine = (req: Req, result: unknown) => JSON.stringify({ id: req.id, ok: true, result }) + '\n';
const errLine = (req: Req, code: string, message: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ id: req.id, ok: false, code, message, traceId: 'tr-' + code, ...extra }) + '\n';
const catalog = (tools: Record<string, unknown>[]) => ({ tools });

describe('D4 清单自愈：SURFACE_DENIED／NOT_APPROVED 拒单＝本枪照回、下一枪重拉目录（⛔ TTL 定时刷新）', () => {
  it('拒单后下一枪先见第二发 sys.listTools（事件驱动自愈，⛔ 旧清单照发）', async () => {
    const rig = await startRig('d4');
    let listCount = 0;
    rig.answer((sock, req) => {
      if (req.tool === 'sys.listTools') {
        listCount++;
        sock.write(okLine(req, catalog(listCount === 1
          ? [{ id: 'x.tool', perm: 'read', sideEffects: 'none', surfaces: ['mcp'], schema: {} }]
          : [{ id: 'x.tool', perm: 'read', sideEffects: 'none', surfaces: ['mcp'], schema: {} }])));
      } else if (listCount === 1) {
        sock.write(errLine(req, 'SURFACE_DENIED', '这颗在 mcp 面被裁'));
      } else {
        sock.write(okLine(req, { ran: true }));
      }
    });
    rig.send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'x.tool', arguments: {} } });
    await waitFor(() => rig.replies.some((r) => r.id === 1), '首枪拒单回包');
    expect(rig.replies[0].result?.isError).toBe(true);
    expect(rig.replies[0].result?.content?.[0].text).toContain('SURFACE_DENIED');
    rig.send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'x.tool', arguments: {} } });
    await waitFor(() => rig.replies.some((r) => r.id === 2), '次枪回包');
    expect(listCount).toBe(2);              // 第二枪前目录被重拉＝自愈发生
    expect(rig.replies[1].result?.content?.[0].text).toContain('"ran": true');
  }, 60000);
});

describe('D5 hint 递送：下游错误契约的「去哪修」必须到 agent 手里', () => {
  it('拒单回包 content 同时带 [code] message、traceId 与 → hint（旧形 hint 整颗丢在桥侧）', async () => {
    const rig = await startRig('d5');
    rig.answer((sock, req) => {
      if (req.tool === 'sys.listTools') sock.write(okLine(req, catalog([{ id: 'x.tool', perm: 'read', sideEffects: 'none', surfaces: ['mcp'], schema: {} }])));
      else sock.write(errLine(req, 'BAD_ARGS', '路径段尾空格', { hint: '段尾空格/点一律如实拒——改整段' }));
    });
    rig.send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'x.tool', arguments: {} } });
    await waitFor(() => rig.replies.some((r) => r.id === 1), '拒单回包');
    const text = rig.replies[0].result?.content?.[0].text ?? '';
    expect(text).toContain('[BAD_ARGS] 路径段尾空格');
    expect(text).toContain('traceId=tr-BAD_ARGS');
    expect(text).toContain('→ 段尾空格/点一律如实拒——改整段');
    expect(rig.replies[0].result?.isError).toBe(true);
  }, 60000);
});

describe('R208 并发帽：maxConcurrent=1 时第二发 FIFO 等位（帽是排队纪律，⛔ 丢枪）', () => {
  it('两枪并发任一拍最多一发在下游在途（在途数⛔越 1＝帽漏）；等位者最终也拿真结果（⛔ 丢枪）', async () => {
    const rig = await startRig('cap');
    const violations: string[] = [];
    let inflight = 0;   // 下游眼里 s.tool 的在途数（来了 +1，回包 −1）
    rig.answer((sock, req) => {
      if (req.tool === 'sys.listTools') {
        sock.write(okLine(req, catalog([{ id: 's.tool', perm: 'read', sideEffects: 'none', surfaces: ['mcp'], maxConcurrent: 1, schema: {} }])));
        return;
      }
      inflight++;
      if (inflight > 1) violations.push(`第 ${rig.downstream.filter((r) => r.tool === 's.tool').length} 发抢跑：在途 ${inflight}`);
      setTimeout(() => { inflight--; sock.write(okLine(req, { order: rig.downstream.length })); }, 200);
    });
    rig.send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 's.tool', arguments: {} } });
    rig.send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 's.tool', arguments: {} } });
    await waitFor(() => rig.replies.some((r) => r.id === 1), '首发回包');
    await waitFor(() => rig.downstream.filter((r) => r.tool === 's.tool').length === 2, '次发放行到下游');
    // 时序钉：次发 s.tool 的请求事件必须排在首发回包之后（FIFO 接棒）
    const iFirst = rig.events.indexOf('reply:1');
    const iSecond = rig.events.lastIndexOf('req:s.tool');
    expect(iFirst).toBeGreaterThan(-1);
    expect(iSecond).toBeGreaterThan(iFirst);
    await waitFor(() => rig.replies.some((r) => r.id === 2), '次发回包');
    // 帽满等位的次发最终也拿到真结果（⛔ 等位者被丢）
    const second = rig.replies.find((r) => r.id === 2)!;
    expect(second.result?.isError).toBeUndefined();
    expect(violations, '并发帽漏：任一拍下同在下游在途的 s.tool 超一发').toEqual([]);
  }, 60000);
});

describe('R208 超时分档：契约 timeoutMs 是上限；审批工具的等待窗 ⛔ 被它剪短（R227——R167d 防复活）', () => {
  it('非审批 300ms 按时炸「超时（300ms）」；审批工具同窗下 1.2s 仍无回包（取 max(300ms, 600s)）', async () => {
    const rig = await startRig('timeout');
    rig.answer((sock, req) => {
      if (req.tool === 'sys.listTools') {
        sock.write(okLine(req, catalog([
          { id: 'fast.tool', perm: 'read', sideEffects: 'none', surfaces: ['mcp'], timeoutMs: 300, schema: {} },
          { id: 'slow.approval', perm: 'write', sideEffects: 'fs', surfaces: ['mcp'], requiresApproval: true, timeoutMs: 300, schema: {} },
        ])));
      }
      // 两发调用都吊住不回——看桥自己多久炸
    });
    const t0 = Date.now();
    rig.send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'fast.tool', arguments: {} } });
    await waitFor(() => rig.replies.some((r) => r.id === 1), 'fast.tool 超时回包');
    const elapsed = Date.now() - t0;
    const err = rig.replies[0].error!;
    expect(err.code).toBe(-32603);
    expect(err.message).toContain('超时（300ms）');   // D8①：亚秒按毫秒报，⛔「超时（0s）」
    expect(elapsed).toBeLessThan(5000);               // 真按 300ms 档炸（⛔ 回落成 30s 档）
    // 审批族：同一张契约 timeoutMs=300，但等人的窗必须 ⊇ 600s——1.2s 时枪必须还活着（零回包）
    rig.send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'slow.approval', arguments: {} } });
    await sleep(1200);
    expect(rig.replies.filter((r) => r.id === 2).length, '审批枪的等待窗被契约 timeoutMs 剪短＝R167d 复活').toBe(0);
  }, 60000);
});

describe('D8② serverInfo.version 从 package.json 现读（⛔ 硬编码漂移）', () => {
  it('initialize 回包 version＝仓根 package.json 的 version（name 对得上才认账）', async () => {
    expect(ROOT_PKG.name).toBe('verilog-visualizer');
    const rig = await startRig('version');
    rig.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    await waitFor(() => rig.replies.some((r) => r.id === 1), 'initialize 回包');
    const info = (rig.replies[0].result as { serverInfo?: { name?: string; version?: string } }).serverInfo!;
    expect(info.name).toBe('verilog-visualizer');
    expect(info.version).toBe(ROOT_PKG.version);
  }, 60000);
});

describe('下游→桥回包帽（R269 对称面：入站有 MAX_LINE＋stalled，出站此前零帽＝无界攒内存）', () => {
  it('下游写超 MAX_LINE 巨包（无换行）＝那一枪立刻作废断管报上限，⛔ 无界攒到死', async () => {
    const rig = await startRig('replycap');
    rig.answer((sock, req) => {
      if (req.tool === 'sys.listTools') {
        sock.write(okLine(req, catalog([{ id: 'fat.tool', perm: 'read', sideEffects: 'none', surfaces: ['mcp'], schema: {} }])));
        return;
      }
      sock.write('q'.repeat(1024 * 1024 + 32));  // 越帽巨包、无换行、吊着不写尾
    });
    rig.send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'fat.tool', arguments: {} } });
    await waitFor(() => rig.replies.some((r) => r.id === 1), '越帽回包的拒收回话', 30000);
    const err = rig.replies[0].error!;
    expect(err.code).toBe(-32603);
    expect(err.message).toContain('上限');
    expect(err.message).toContain('作废');
  }, 60000);
});

describe('D4② 清单缓存复用（与自愈成对：连续成功⛔每枪重拉，被拒才作废重拉）', () => {
  it('两枪连续成功＝sys.listTools 只拉一发（缓存复用；⛔ 退化成每枪重拉）', async () => {
    const rig = await startRig('cache');
    let listCount = 0;
    rig.answer((sock, req) => {
      if (req.tool === 'sys.listTools') {
        listCount++;
        sock.write(okLine(req, catalog([{ id: 'x.tool', perm: 'read', sideEffects: 'none', surfaces: ['mcp'], schema: {} }])));
      } else {
        sock.write(okLine(req, { ran: listCount }));
      }
    });
    rig.send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'x.tool', arguments: {} } });
    await waitFor(() => rig.replies.some((r) => r.id === 1), '首枪回包');
    rig.send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'x.tool', arguments: {} } });
    await waitFor(() => rig.replies.some((r) => r.id === 2), '次枪回包');
    expect(listCount).toBe(1);   // 第二枪吃缓存——事件驱动作废（D4①那颗钉）之外，平时零重拉
  }, 60000);
});

describe('D7 清单拉不到＝退回默认（无帽照跑），⛔ 元数据失败挡死正调用', () => {
  it('下游整根缺席时 tools/call 照走到调用那步：-32603「连不上」＝管道层的败，⛔ 清单层的卡死', async () => {
    const project = join(__dirname, `vv-d7-${Date.now()}`); // 无假下游＝连清单带管道全不在
    const child = spawn(process.execPath, [SERVER, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
    children.push(child);
    const replies: Reply[] = [];
    createInterface({ input: child.stdout }).on('line', (l) => { try { replies.push(JSON.parse(l)); } catch { /* 颗数断言自然红 */ } });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'sys.ping', arguments: {} } }) + '\n');
    await waitFor(() => replies.length >= 1, 'D7 回包', 30000);
    expect(replies[0].error?.code).toBe(-32603);
    expect(replies[0].error?.message).toContain('连不上');   // 走到真调用才败＝清单失败没挡路
  }, 60000);
});
