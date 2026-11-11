// MCP 桥 ↔ 下游命名管道断连纪律直测（D2，2026-11-04 审计落锤后首套自动化复跑）。
// 架起**假下游**（net 命名管道服务器，工程根现编 ⇒ 管名唯一，⛔ 撞真编辑器）：
//   场景A 连上零回包即断 → 那一枪必须 reject（旧形 Promise 永挂＝agent 干等）；
//   场景B 写半行残帧即断 → 如实报残帧颗数，⛔ 把截断 JSON 试解析当成功交付；
//   场景C 开心路径全链——顺钉桥发往下游的信封形状（{id,tool,args}，一枪一连接）。
import { describe, it, expect, afterEach } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import net from 'node:net';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { pipeNameFor } = require(join(__dirname, '..', '..', 'mcp', 'mcp-server.cjs')) as { pipeNameFor: (r: string) => string };
const SERVER = join(__dirname, '..', '..', 'mcp', 'mcp-server.cjs');

const children: ChildProcess[] = [];
const servers: net.Server[] = [];
afterEach(() => { for (const c of children.splice(0)) c.kill(); for (const s of servers.splice(0)) s.close(); });

type Downstream = (sock: net.Socket, request: Record<string, unknown>) => void;

/** 起假下游＋真桥，发一发 tools/call，交 {回包, 下游收到的请求}。 */
function runScenario(tag: string, onRequest: Downstream, timeoutMs = 30000):
  Promise<{ reply: Record<string, unknown>; requests: Record<string, unknown>[] }> {
  const project = join(__dirname, `vv-fake-${tag}-${Date.now()}`); // 唯一根 ⇒ 唯一管名
  const pipe = pipeNameFor(project);
  const requests: Record<string, unknown>[] = [];
  return new Promise((resolve, reject) => {
    const server = net.createServer((sock) => {
      let buf: Buffer = Buffer.alloc(0);
      sock.on('data', (d: Buffer) => {
        buf = Buffer.concat([buf, d]);
        const nl = buf.indexOf(0x0a);
        if (nl < 0) return;
        let req: Record<string, unknown>;
        try { req = JSON.parse(buf.subarray(0, nl).toString('utf8')); } catch { sock.destroy(); return; }
        requests.push(req);
        onRequest(sock, req);
      });
      sock.on('error', () => { /* 桥主动断管不算故障 */ });
    });
    server.on('error', reject);
    servers.push(server);
    server.listen(pipe, () => {
      const child = spawn(process.execPath, [SERVER, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
      children.push(child);
      const rl = createInterface({ input: child.stdout });
      rl.on('line', (l) => {
        let msg: Record<string, unknown>; try { msg = JSON.parse(l); } catch { return; }
        if (msg.id === 1) { rl.close(); resolve({ reply: msg, requests }); }
      });
      child.on('error', reject);
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'sys.ping', arguments: {} } }) + '\n');
    });
    setTimeout(() => reject(new Error(`场景 ${tag} 超时；下游已收 ${requests.length} 发`)), timeoutMs);
  });
}

const ok = (req: Record<string, unknown>, result: unknown) =>
  JSON.stringify({ id: req.id, ok: true, result }) + '\n';

describe('MCP 桥 ↔ 下游管道断连纪律（D2：未结算的一律 reject，⛔ 永挂）', () => {
  it('A：下游连上后零回包即断 → -32603 报「无回包即断开」（旧形＝Promise 永挂，T15 格 3.5s 零回包）', async () => {
    const { reply, requests } = await runScenario('void', (sock) => sock.destroy());
    expect(requests.length).toBeGreaterThanOrEqual(1); // fetchToolMeta 先发 sys.listTools
    const err = reply.error as { code: number; message: string };
    expect(err.code).toBe(-32603);
    expect(err.message).toContain('无回包即断开');
  }, 60000);

  it('B：下游写半行残帧（无换行）即断 → 如实报残帧字节数，⛔ 试解析截断 JSON', async () => {
    const { reply } = await runScenario('halfframe', (sock) => {
      sock.write('{"id":1,"ok":tru', () => sock.destroy());
    });
    const err = reply.error as { code: number; message: string };
    expect(err.code).toBe(-32603);
    expect(err.message).toContain('残帧');
    expect(err.message).toContain('作废');
  }, 60000);

  it('C：开心全链——sys.listTools 目录 → sys.ping 真调用；顺钉下游信封形状（一枪一连接、{id,tool,args}）', async () => {
    const { reply, requests } = await runScenario('happy', (sock, req) => {
      if (req.tool === 'sys.listTools') {
        sock.write(ok(req, { tools: [{ id: 'sys.ping', title: '活体', description: 'd', perm: 'read', sideEffects: 'none', surfaces: ['mcp'], schema: {} }] }));
      } else {
        sock.write(ok(req, { pong: true, activation: 7 }));
      }
    });
    // 信封形状：第一发必是 sys.listTools（目录现读），第二发是sys.ping；键名 tool/args 逐字
    expect(requests[0].tool).toBe('sys.listTools');
    expect(requests[1].tool).toBe('sys.ping');
    expect(requests[1].args).toEqual({});
    for (const r of requests) { expect(Object.keys(r).sort()).toEqual(['args', 'id', 'tool']); }
    const result = reply.result as { content?: { text: string }[]; isError?: boolean };
    expect(result.isError).toBeUndefined();
    expect(result.content?.[0].text).toContain('"pong": true');
  }, 60000);

  it('D：tools/list＝下游目录真转发——schema 逐字透传、annotations 按 N1 折好（契约说的才是言）', async () => {
    const project = join(__dirname, `vv-toolslist-${Date.now()}`);
    const pipe = pipeNameFor(project);
    const catalog = { tools: [
      { id: 'res.listProject', title: '列出工程', description: '只读列举', perm: 'read', sideEffects: 'none',
        surfaces: ['mcp'], schema: { type: 'object', properties: { verbose: { type: 'boolean' } }, required: [] }, idempotent: true },
      { id: 'sys.exec', title: '跑命令', description: '执行', perm: 'write', sideEffects: 'proc', surfaces: ['mcp'], schema: {}, requiresApproval: true },
    ] };
    const server = net.createServer((sock) => {
      sock.on('data', (d: Buffer) => {
        const nl = d.indexOf(0x0a);
        if (nl < 0) return;
        const req = JSON.parse(d.subarray(0, nl).toString('utf8'));
        if (req.tool === 'sys.listTools') sock.write(JSON.stringify({ id: req.id, ok: true, result: catalog }) + '\n');
        else sock.destroy();
      });
      sock.on('error', () => { /* 桥断管不算故障 */ });
    });
    servers.push(server);
    await new Promise<void>((res, rej) => { server.on('error', rej); server.listen(pipe, () => res()); });
    const child = spawn(process.execPath, [SERVER, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
    children.push(child);
    const reply = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const rl = createInterface({ input: child.stdout });
      rl.on('line', (l) => { try { const m = JSON.parse(l); if (m.id === 1) { rl.close(); resolve(m); } } catch { /* 非 JSON 行忽略 */ } });
      child.on('error', reject);
      setTimeout(() => reject(new Error('tools/list 回包超时')), 30000);
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) + '\n');
    });
    const tools = (reply.result as { tools: Record<string, unknown>[] }).tools;
    expect(tools.length).toBe(2);
    // 逐字段转发：name/id、title 逐字；inputSchema 深等透传（⛔ 桥自己裁字段）；
    // description＝桥按契约**装饰**（agent 看的审批/副作用/回值一句话，R208 起是刻意的，⛔ 裸透传）
    expect(tools[0].name).toBe('res.listProject');
    expect(tools[0].title).toBe('列出工程');
    expect(tools[0].description).toBe('只读列举（perm=read；sideEffects=none；回值=未声明）');
    expect(tools[0].inputSchema).toEqual(catalog.tools[0].schema);
    // N1 折法：只读幂等 → readOnly∧idempotent；exec → destructive∧openWorld（且⛔ 乱标 idempotent）
    expect(tools[0].annotations).toEqual({ readOnlyHint: true, idempotentHint: true });
    expect(tools[1].name).toBe('sys.exec');
    expect(tools[1].description).toBe('执行（perm=write；sideEffects=proc；须用户批准；回值=未声明）'); // 审批那句也在
    expect(tools[1].annotations).toEqual({ destructiveHint: true, openWorldHint: true });
  }, 60000);

  it('E：下游缺席时 tools/list 照 -32603 炸（如实报错，⛔ 回一张空清单冒充「没工具」）', async () => {
    const project = join(__dirname, `vv-toolslist-down-${Date.now()}`); // 无假下游＝管不在
    const child = spawn(process.execPath, [SERVER, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
    children.push(child);
    const reply = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const rl = createInterface({ input: child.stdout });
      rl.on('line', (l) => { try { const m = JSON.parse(l); if (m.id === 1) { rl.close(); resolve(m); } } catch { /* 非 JSON 行忽略 */ } });
      child.on('error', reject);
      setTimeout(() => reject(new Error('tools/list 回包超时')), 30000);
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) + '\n');
    });
    expect((reply.error as { code: number }).code).toBe(-32603);
  }, 60000);
});
