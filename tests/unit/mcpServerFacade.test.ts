import { afterEach, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import net from 'node:net';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { pipeNameFor } = require(join(__dirname, '..', '..', 'mcp', 'mcp-server.cjs')) as { pipeNameFor: (root: string) => string };
const SERVER = join(__dirname, '..', '..', 'mcp', 'mcp-server.cjs');
const children: ChildProcess[] = [];
const servers: net.Server[] = [];
afterEach(() => {
  for (const child of children.splice(0)) child.kill();
  for (const server of servers.splice(0)) server.close();
});

type Request = { id: number; tool: string; args: Record<string, unknown> };
type Reply = {
  id: unknown;
  error?: { code: number; message: string };
  result?: { tools?: Record<string, unknown>[]; content?: { text: string }[]; isError?: boolean };
};
interface Rig {
  replies: Reply[];
  downstream: Request[];
  events: string[];
  send(message: unknown): void;
  answer(handler: (socket: net.Socket, request: Request) => void): void;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitFor(condition: () => boolean, label: string, timeoutMs = 10000): Promise<void> {
  const started = Date.now();
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error(`等不到：${label}`);
    await sleep(20);
  }
}
const okLine = (request: Request, result: unknown) =>
  JSON.stringify({ id: request.id, ok: true, result }) + '\n';
const defaultCatalog = {
  tools: [{
    id: 'x.tool',
    title: 'Test tool',
    description: 'Run a test operation.',
    perm: 'read',
    sideEffects: 'none',
    surfaces: ['mcp'],
    schema: { type: 'object', properties: { value: { type: 'string' } } },
  }],
};

async function startRig(tag: string, catalog: { tools: Record<string, unknown>[] } = defaultCatalog): Promise<Rig> {
  const project = join(__dirname, `vv-facade-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const pipe = pipeNameFor(project);
  const rig: Rig = { replies: [], downstream: [], events: [], send: () => {}, answer: () => {} };
  let handler: (socket: net.Socket, request: Request) => void = (socket, request) => {
    if (request.tool === 'sys.listTools') socket.write(okLine(request, catalog));
    else socket.write(okLine(request, { called: request.tool, args: request.args }));
  };
  rig.answer = (next) => { handler = next; };
  const server = net.createServer((socket) => {
    let buffer = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      const newline = buffer.indexOf(0x0a);
      if (newline < 0) return;
      const request = JSON.parse(buffer.subarray(0, newline).toString('utf8')) as Request;
      buffer = buffer.subarray(newline + 1);
      rig.downstream.push(request);
      rig.events.push(`req:${request.tool}`);
      handler(socket, request);
    });
    socket.on('error', () => {});
  });
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.on('error', reject);
    server.listen(pipe, resolve);
  });
  const child = spawn(process.execPath, [SERVER, '--facade', '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
  children.push(child);
  createInterface({ input: child.stdout }).on('line', (line) => {
    try {
      const reply = JSON.parse(line) as Reply;
      rig.replies.push(reply);
      rig.events.push(`reply:${String(reply.id)}`);
    } catch {}
  });
  rig.send = (message) => child.stdin.write(JSON.stringify(message) + '\n');
  return rig;
}

const call = (id: number, name: string, args: Record<string, unknown> = {}) => ({
  jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args },
});
const textOf = (reply: Reply) => reply.result?.content?.[0]?.text ?? '';

describe('MCP dynamic facade', () => {
  it('advertises only three compact tools without reading a second registry', async () => {
    const rig = await startRig('shape');
    rig.send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
    await waitFor(() => rig.replies.some((reply) => reply.id === 1), 'facade tools/list');
    const tools = rig.replies[0].result!.tools!;
    expect(tools.map((tool) => tool.name)).toEqual(['tools.list', 'tools.describe', 'tools.call']);
    const callTool = tools.find((tool) => tool.name === 'tools.call') as {
      description: string;
      inputSchema: { properties: Record<string, unknown>; additionalProperties: boolean };
    };
    // R669：目标实参平铺在根上——schema 不再露 args 第二层，否则 qwen 写长文会漏根右括号
    expect(callTool.inputSchema.properties).not.toHaveProperty('args');
    expect(callTool.inputSchema.additionalProperties).toBe(true);
    expect(callTool.description).toContain('top level');
    expect(Buffer.byteLength(JSON.stringify(tools))).toBeLessThan(2500);
    expect(rig.downstream).toEqual([]);
  });

  it('lists live tool rosters (name/title/blurb) without full descriptions or schemas', async () => {
    const rig = await startRig('list');
    rig.send(call(1, 'tools.list'));
    await waitFor(() => rig.replies.some((reply) => reply.id === 1), 'dynamic list');
    // MCP tools/call 的正文只认 content[]；名册不能裸挂在 result 上（否则合规客户端读到空输出）。
    expect(rig.replies[0].result?.content).toHaveLength(1);
    const listed = JSON.parse(textOf(rig.replies[0])) as { total: number; tools: Record<string, unknown>[]; hint?: string };
    expect(listed.total).toBe(1);
    expect(listed.tools).toEqual([{
      name: 'x.tool',
      title: 'Test tool',
      blurb: 'Run a test operation.（perm=read；sideEffects=none；回值=未声明）'.slice(0, 80),
    }]);
    expect(listed.tools[0]).not.toHaveProperty('inputSchema');
    expect(listed.tools[0]).not.toHaveProperty('description');
    expect(listed.hint).toContain('tools.describe');
    expect(rig.downstream.map((request) => request.tool)).toEqual(['sys.listTools']);
  });

  it('R629: keeps the roster reply light even with a fat full contract', async () => {
    const fat = Array.from({ length: 150 }, (_, i) => ({
      id: `fam.tool${i}`,
      title: `Tool ${i}`,
      description: `第 ${i} 颗的契约正文。` + '长描述灌水。'.repeat(120),
      perm: 'read',
      sideEffects: 'none',
      surfaces: ['mcp'],
      schema: { type: 'object' },
    }));
    const rig = await startRig('fatlist', { tools: fat });
    rig.send(call(1, 'tools.list'));
    await waitFor(() => rig.replies.some((reply) => reply.id === 1), 'fat roster reply');
    const listed = JSON.parse(textOf(rig.replies[0])) as { total: number; tools: Record<string, unknown>[] };
    expect(listed.total).toBe(150);
    const bytes = Buffer.byteLength(JSON.stringify(rig.replies[0]));
    expect(bytes).toBeLessThan(60_000);   // 定罪线：全文形同规模 ≈ 1MB＋；轻名册形必须 <60KB
    for (const tool of listed.tools) {
      expect(String(tool.blurb).length).toBeLessThanOrEqual(80);
    }
  });

  it('describes through the authoritative preflight without inventing caller identity', async () => {
    const rig = await startRig('describe');
    rig.answer((socket, request) => {
      if (request.tool === 'sys.describeTool') socket.write(okLine(request, { tool: request.args.tool, ready: true }));
      else socket.destroy();
    });
    rig.send(call(1, 'tools.describe', { tool: 'x.tool', args: { value: 'v' } }));
    await waitFor(() => rig.replies.some((reply) => reply.id === 1), 'dynamic describe');
    expect(rig.downstream).toEqual([{
      id: expect.any(Number),
      tool: 'sys.describeTool',
      args: { tool: 'x.tool', args: { value: 'v' } },
    }]);
    expect(JSON.parse(textOf(rig.replies[0]))).toEqual({ tool: 'x.tool', ready: true });
  });

  it('normalizes the OpenCode server prefix back to a bare registry id', async () => {
    const rig = await startRig('prefixed');
    rig.answer((socket, request) => {
      if (request.tool === 'sys.describeTool') socket.write(okLine(request, { tool: request.args.tool }));
      else socket.destroy();
    });
    rig.send(call(1, 'tools.describe', { tool: 'verilog-visualizer_x_tool' }));
    await waitFor(() => rig.replies.some((reply) => reply.id === 1), 'prefixed describe');
    expect(rig.downstream[0].args.tool).toBe('x.tool');
    expect(JSON.parse(textOf(rig.replies[0]))).toEqual({ tool: 'x.tool' });
  });

  it('describes its own facade tools instead of reporting them unregistered', async () => {
    const rig = await startRig('facadedescribe');
    rig.send(call(1, 'tools.describe', { tool: 'verilog-visualizer_tools_list' }));
    await waitFor(() => rig.replies.some((reply) => reply.id === 1), 'facade describe');
    expect(rig.downstream).toEqual([]);
    const described = JSON.parse(textOf(rig.replies[0])) as { tool: string; gates: { verdict: string }; card: { id: string } };
    expect(described.tool).toBe('tools.list');
    expect(described.gates.verdict).toBe('ready');
    expect(described.card.id).toBe('tools.list');
  });

  it('calls the selected tool through the existing pipe execution path', async () => {
    const rig = await startRig('call');
    rig.send(call(1, 'tools.call', { tool: 'x.tool', args: { value: 'payload' } }));
    await waitFor(() => rig.replies.some((reply) => reply.id === 1), 'dynamic call');
    expect(rig.downstream.map((request) => request.tool)).toEqual(['sys.listTools', 'x.tool']);
    expect(rig.downstream[1].args).toEqual({ value: 'payload' });
    expect(JSON.parse(textOf(rig.replies[0]))).toEqual({ called: 'x.tool', args: { value: 'payload' } });
  });

  it('R669: accepts flat target arguments next to tool (no nested args brace)', async () => {
    const rig = await startRig('flat-call');
    rig.send(call(1, 'tools.call', {
      tool: 'x.tool',
      value: 'multi\nline\ncontent',
      overwrite: true,
    }));
    await waitFor(() => rig.replies.some((reply) => reply.id === 1), 'flat dynamic call');
    expect(rig.downstream.map((request) => request.tool)).toEqual(['sys.listTools', 'x.tool']);
    expect(rig.downstream[1].args).toEqual({ value: 'multi\nline\ncontent', overwrite: true });
    expect(JSON.parse(textOf(rig.replies[0]))).toEqual({
      called: 'x.tool',
      args: { value: 'multi\nline\ncontent', overwrite: true },
    });
  });

  it('rejects unknown facade names and malformed target arguments before the pipe', async () => {
    const rig = await startRig('invalid');
    rig.send(call(1, 'tools.nope'));
    rig.send(call(2, 'tools.describe', { tool: 42 }));
    rig.send(call(3, 'tools.call', { tool: 'x.tool', args: [] }));
    await waitFor(() => rig.replies.length === 3, 'three invalid replies');
    expect(rig.replies.map((reply) => reply.error?.code)).toEqual([-32602, -32602, -32602]);
    expect(rig.downstream).toEqual([]);
  });

  it('uses the selected tool timeout instead of the facade timeout', async () => {
    const rig = await startRig('timeout', {
      tools: [{ ...defaultCatalog.tools[0], timeoutMs: 120 }],
    });
    rig.answer((socket, request) => {
      if (request.tool === 'sys.listTools') socket.write(okLine(request, {
        tools: [{ ...defaultCatalog.tools[0], timeoutMs: 120 }],
      }));
    });
    rig.send(call(1, 'tools.call', { tool: 'x.tool', args: {} }));
    await waitFor(() => rig.replies.some((reply) => reply.id === 1), 'selected timeout');
    expect(rig.replies[0].error?.message).toContain('超时（120ms）');
  });

  it('keeps dynamic-approval calls waiting and still supports cancellation', async () => {
    const rig = await startRig('approval', {
      tools: [{ ...defaultCatalog.tools[0], timeoutMs: 120, dynamicApproval: true }],
    });
    rig.answer((socket, request) => {
      if (request.tool === 'sys.listTools') socket.write(okLine(request, {
        tools: [{ ...defaultCatalog.tools[0], timeoutMs: 120, dynamicApproval: true }],
      }));
    });
    rig.send(call(1, 'tools.call', { tool: 'x.tool', args: {} }));
    await waitFor(() => rig.downstream.some((request) => request.tool === 'x.tool'), 'approval call in flight');
    await sleep(1300);
    expect(rig.replies.some((reply) => reply.id === 1)).toBe(false);
    rig.send({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 1 } });
    await waitFor(() => rig.replies.some((reply) => reply.id === 1), 'cancel reply');
    expect(rig.replies[0].error?.code).toBe(-32800);
    expect(rig.replies[0].error?.message).toContain('撤销执行');
  });

  it('enforces the selected tool concurrency cap for facade calls', async () => {
    const rig = await startRig('concurrency', {
      tools: [{ ...defaultCatalog.tools[0], maxConcurrent: 1 }],
    });
    let active = 0;
    let peak = 0;
    rig.answer((socket, request) => {
      if (request.tool === 'sys.listTools') {
        socket.write(okLine(request, { tools: [{ ...defaultCatalog.tools[0], maxConcurrent: 1 }] }));
        return;
      }
      active += 1;
      peak = Math.max(peak, active);
      setTimeout(() => {
        active -= 1;
        socket.write(okLine(request, { order: rig.downstream.length }));
      }, 120);
    });
    rig.send(call(1, 'tools.call', { tool: 'x.tool', args: {} }));
    rig.send(call(2, 'tools.call', { tool: 'x.tool', args: {} }));
    await waitFor(() => rig.replies.filter((reply) => reply.id === 1 || reply.id === 2).length === 2, 'both queued calls');
    expect(peak).toBe(1);
    expect(rig.events.lastIndexOf('req:x.tool')).toBeGreaterThan(rig.events.indexOf('reply:1'));
  });
});
