// @vitest-environment node
import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Stub = typeof import('./vscodeApiStub');
type ExecuteTool = typeof import('../../extension/src/toolRegistry').executeTool;
type ToolErrorClass = typeof import('../../extension/src/toolRegistry').ToolError;
type CanvasAck = { ok: boolean; payload: Record<string, unknown> };
type CopyMessage = { vvh: string; op: string; cmd: string; id: string; args: Record<string, unknown> };

const ROOT = path.resolve(__dirname, '..', '..');
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';
const SCHEMA_DESCRIPTION =
  'MCP mode: omit files to copy the current compile canvas main graph and all subparts; explicit files (including []) writes the caller-supplied batch.';
const MAIN = { name: 'top/top_sandbox', content: '{"cells":[{"id":"out","type":"Output"}]}' };
const PART = { name: 'top/adder', content: '{"cells":[{"id":"in","type":"Input"}]}' };
const MCP_CALLER = { surface: 'mcp', subject: 'agent', interactive: false } as const;
const RPC_CALLER = { surface: 'rpc', subject: 'ui', interactive: true } as const;

let vscode: Stub;
let ctx: any;
let executeTool: ExecuteTool;
let ToolError: ToolErrorClass;
let setActiveCanvas: typeof import('../../extension/src/activeCanvas').setActiveCanvas;
let clearActiveCanvas: typeof import('../../extension/src/activeCanvas').clearActiveCanvas;
let deliverCanvasAck: typeof import('../../extension/src/canvasAck').deliverCanvasAck;
const canvases: object[] = [];

beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }] });
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
  (await import('../../extension/src/toolsFs')).registerFilesystemTools();
  const domain = await import('../../extension/src/toolsDomain');
  domain.registerDomainTools();
  (await import('../../extension/src/toolsShell')).registerShellTools();
  const dispatch = await import('../../extension/src/dispatch');
  dispatch.registerRpcTools();   // production calls this again: must stay idempotent after p98 installs the wrapper
  domain.setCompileRunner(async () => undefined);
  ({ executeTool, ToolError } = await import('../../extension/src/toolRegistry'));
  ({ setActiveCanvas, clearActiveCanvas } = await import('../../extension/src/activeCanvas'));
  ({ deliverCanvasAck } = await import('../../extension/src/canvasAck'));
  ctx = {
    subscriptions: [], extensionUri: vscode.Uri.file(EXT_DIR), extensionPath: EXT_DIR,
    globalStorageUri: vscode.Uri.file(GLOBAL_HOME), extensionMode: 1,
  };
});

afterEach(() => {
  for (const canvas of canvases.splice(0)) clearActiveCanvas(canvas as never);
  vi.useRealTimers();
});

function fileText(abs: string): string | undefined {
  const bytes = vscode.state.files.get(vscode.Uri.file(abs).path.toLowerCase());
  return bytes ? new TextDecoder().decode(bytes) : undefined;
}

function fakeCanvas(reply: (msg: CopyMessage) => Promise<CanvasAck>): { messages: CopyMessage[]; webview: object } {
  const messages: CopyMessage[] = [];
  const webview = {
    postMessage: async (raw: unknown) => {
      const msg = raw as CopyMessage;
      messages.push(msg);
      const ack = await reply(msg);
      deliverCanvasAck({ vvh: 'res', op: 'canvasAck', id: msg.id, ...ack });
      return true;
    },
  };
  canvases.push(webview);
  setActiveCanvas(webview as never, 'panel');
  return { messages, webview };
}

async function toolError(p: Promise<unknown>): Promise<InstanceType<ToolErrorClass>> {
  const e = await p.then(() => null, (err: unknown) => err);
  expect(e).toBeInstanceOf(ToolError);
  return e as InstanceType<ToolErrorClass>;
}

describe('sim.reset omitted-canvas routing', () => {
  it('targets only sandbox when reset omits canvas, while unnamed step still broadcasts', async () => {
    const { messages } = fakeCanvas(async () => ({ ok: true, payload: {} }));
    expect(await executeTool(ctx, MCP_CALLER, 'sim.reset', {})).toEqual({ ok: true, payload: {} });
    expect(messages[0]).toMatchObject({ cmd: 'simReset', args: { canvas: 'sandbox' } });
    expect(await executeTool(ctx, MCP_CALLER, 'sim.step', {})).toEqual({ ok: true, payload: {} });
    expect(messages[1]).toMatchObject({ cmd: 'simStep', args: {} });
  });

  it('keeps explicit compile refusal and rejects explicit null before delivery', async () => {
    const { messages } = fakeCanvas(async () => ({
      ok: false, payload: { reason: 'unsupported on compile canvas' },
    }));
    const e1 = await toolError(executeTool(ctx, MCP_CALLER, 'sim.reset', { canvas: 'compile' }));
    expect(e1.code).toBe('UNSUPPORTED');
    expect(messages[0]).toMatchObject({ cmd: 'simReset', args: { canvas: 'compile' } });
    const e2 = await toolError(executeTool(ctx, MCP_CALLER, 'sim.reset', { canvas: null }));
    expect(e2.code).toBe('BAD_ARGS');
    expect(messages).toHaveLength(1);
  });

  it('returns NOT_FOUND when sandbox-only reset has no live canvas', async () => {
    vi.useFakeTimers();
    const e = await toolError(executeTool(ctx, MCP_CALLER, 'sim.reset', {}));
    expect(e.code).toBe('NOT_FOUND');
    vi.advanceTimersByTime(5000);
    vi.useRealTimers();
  });

  it('publishes reset-specific default semantics without changing the shared canvas schema', async () => {
    const { getTool } = await import('../../extension/src/toolRegistry');
    const reset = getTool('sim.reset')!;
    const step = getTool('sim.step')!;
    const resetCanvas = reset.schema.properties.canvas as { description?: string };
    const stepCanvas = step.schema.properties.canvas as { description?: string };
    expect(reset.description).toContain('缺省只投沙盒');
    expect(resetCanvas.description).toContain('缺省＝只投沙盒');
    expect(stepCanvas.description).toContain('缺省＝两画布广播');
  });
});

describe('p98 host.copyToSandbox MCP compile-canvas mode', () => {
  it('keeps one tool ledger and the existing write contract, with matching shell usage docs', async () => {
    const { getTool, listTools } = await import('../../extension/src/toolRegistry');
    const { loadApiContract } = await import('../../extension/src/apiSurface');
    const def = getTool('host.copyToSandbox');
    expect(def).toBeDefined();
    expect(listTools().filter((t) => t.id === 'host.copyToSandbox')).toHaveLength(1);
    expect(Object.keys(def!.schema.properties)).toEqual(['files']);
    expect(Reflect.get(def!.schema, 'description')).toBeUndefined();
    const listed = await executeTool(ctx, MCP_CALLER, 'sys.listTools', {}) as {
      tools: Array<{ id: string; schema: Record<string, unknown> }>;
    };
    const card = listed.tools.find((t) => t.id === 'host.copyToSandbox');
    expect(card?.schema.description).toBe(SCHEMA_DESCRIPTION);
    const contract = loadApiContract().tools['host.copyToSandbox'];
    expect(contract).toMatchObject({
      perm: 'file-write', sideEffects: 'file-write', surfaces: ['rpc', 'mcp'],
      returns: 'string[]', requiresApproval: false,
    });
    const rust = fs.readFileSync(path.join(ROOT, 'src-tauri/src/mcpserver.rs'), 'utf8');
    expect(rust).toContain(SCHEMA_DESCRIPTION);
    expect(rust).toContain('o.insert("description".to_string(), json!(COMPILE_COPY_SANDBOX_USAGE));');
    expect(rust).toContain('"cmd": "copyToSandbox"');
  });

  it('returns the real landed main+subpart paths only after the canvas RPC write resolves', async () => {
    const events: string[] = [];
    const { messages } = fakeCanvas(async () => {
      events.push('write-start');
      const written = await executeTool(ctx, RPC_CALLER, 'host.copyToSandbox', { files: [MAIN, PART] });
      events.push('write-done');
      return { ok: true, payload: { written } };
    });
    const result = await executeTool(ctx, MCP_CALLER, 'host.copyToSandbox', {});
    expect(result).toEqual(['top/top_sandbox.djs', 'top/adder.djs']);
    expect(events).toEqual(['write-start', 'write-done']);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      vvh: 'push', op: 'canvasCmd', cmd: 'copyToSandbox', args: { canvas: 'compile' },
    });
    expect(messages[0].id).not.toBe('');
    expect(fileText('D:/p/top/top_sandbox.djs')).toBe(MAIN.content);
    expect(fileText('D:/p/top/adder.djs')).toBe(PART.content);
    expect(fileText('D:/p/top/.verilogviz.json')).toContain('adder');
  });

  it('preserves explicit files, including an empty batch, without pushing a canvas command', async () => {
    const { messages } = fakeCanvas(async () => ({ ok: true, payload: { written: ['must-not-be-used'] } }));
    expect(await executeTool(ctx, MCP_CALLER, 'host.copyToSandbox', { files: [] })).toEqual([]);
    expect(await executeTool(ctx, MCP_CALLER, 'host.copyToSandbox', { files: [MAIN] })).toEqual(['top/top_sandbox.djs']);
    expect(messages).toHaveLength(0);
    expect(fileText('D:/p/top/top_sandbox.djs')).toBe(MAIN.content);
  });

  it('keeps RPC omitted-files behavior as BAD_ARGS', async () => {
    const { messages } = fakeCanvas(async () => ({ ok: true, payload: { written: ['must-not-be-used'] } }));
    const e = await toolError(executeTool(ctx, RPC_CALLER, 'host.copyToSandbox', {}));
    expect(e.code).toBe('BAD_ARGS');
    expect(messages).toHaveLength(0);
  });

  it('maps no-compiled-circuit and real copy failures without losing the canvas message', async () => {
    const noCircuit = fakeCanvas(async () => ({
      ok: false, payload: { reason: 'no-compiled-circuit', message: '先编译出电路，再复制到沙盒。' },
    }));
    const e1 = await toolError(executeTool(ctx, MCP_CALLER, 'host.copyToSandbox', {}));
    expect(e1.code).toBe('NOT_FOUND');
    expect(e1.message).toContain('先编译出电路');
    clearActiveCanvas(noCircuit.webview as never);

    fakeCanvas(async () => ({
      ok: false, payload: { reason: 'copy-failed', message: 'partially written: top/top_sandbox.djs' },
    }));
    const e2 = await toolError(executeTool(ctx, MCP_CALLER, 'host.copyToSandbox', {}));
    expect(e2.code).toBe('HANDLER_ERROR');
    expect(e2.message).toContain('partially written: top/top_sandbox.djs');
  });

  it('surfaces a real partial-write failure and the path that already landed', async () => {
    vscode.state.failWrites.push('/top/adder.djs');
    fakeCanvas(async () => {
      try {
        const written = await executeTool(ctx, RPC_CALLER, 'host.copyToSandbox', { files: [MAIN, PART] });
        return { ok: true, payload: { written } };
      } catch (e) {
        return { ok: false, payload: { reason: 'copy-failed', message: e instanceof Error ? e.message : String(e) } };
      }
    });
    const e = await toolError(executeTool(ctx, MCP_CALLER, 'host.copyToSandbox', {}));
    expect(e.code).toBe('HANDLER_ERROR');
    expect(e.message).toContain('top/top_sandbox.djs');
    expect(fileText('D:/p/top/top_sandbox.djs')).toBe(MAIN.content);
    expect(fileText('D:/p/top/adder.djs')).toBeUndefined();
  });

  it.each([
    ['missing', {}],
    ['empty', { written: [] }],
    ['bad-item', { written: ['top/top_sandbox.djs', 42] }],
  ])('rejects a %s success payload instead of claiming files landed', async (_label, payload) => {
    fakeCanvas(async () => ({ ok: true, payload }));
    const e = await toolError(executeTool(ctx, MCP_CALLER, 'host.copyToSandbox', {}));
    expect(e.code).toBe('HANDLER_ERROR');
    expect(e.message).toContain('written:string[]');
  });

  it('returns NOT_FOUND when no live canvas accepts the command', async () => {
    vi.useFakeTimers();
    const e = await toolError(executeTool(ctx, MCP_CALLER, 'host.copyToSandbox', {}));
    expect(e.code).toBe('NOT_FOUND');
    vi.advanceTimersByTime(5000);   // reap the no-push waiter; its rejection is intentionally observed
    vi.useRealTimers();
  });
});
