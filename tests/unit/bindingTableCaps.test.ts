/**
 * R235／#114：`res.readBindingTables` 的单表帽要说得清三件事——**哪一层**、**少几颗**、**哪顶帽真的绑住了它**。
 *
 * 旧形状：只有一颗总 `truncated`（多层链里被切的是哪层⛔ 知道），而且超字节帽时只切到 200 键——
 * 200 颗长值仍能越过 32KB＝描述里那顶字节帽是假的（这一格由 ② 那条臂正件钉住：`bytes ≤ 帽` 在每一层都成立）。
 * ⚠ 契约那颗尺（`contractReturns.test.ts`）只比**顶层键名集**，嵌套体内部⛔ 在它射程里（它自己档头写着这条）——
 *   所以这一族的嵌套层四颗字段必须由这颗档自己打真枪验，⛔ 把"契约过了"当"形状验过了"。
 */
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Stub = typeof import('./vscodeApiStub');
let vscode: Stub;
beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine();
});

const CAP_BYTES = 32 * 1024;
const KEY_CAP = 200;

const ctx = () => ({
  subscriptions: [] as unknown[],
  extensionUri: vscode.Uri.file('D:/vv-studio/vscode/extensions/verilog-visualizer'),
  globalStorageUri: vscode.Uri.file('C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode'),
  extensionMode: 1,
});

async function bootWith(tables: Record<string, unknown>): Promise<void> {
  process.env.VV_MCP = 'off';
  const ext = await import('../../extension/src/extension');
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
  vscode.resetMachine({
    appRoot: 'D:/vv-studio/vscode',
    workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }],
  });
  vscode.seedText('D:/p/top.v', 'module top; endmodule\n');
  for (const [dir, table] of Object.entries(tables)) {
    vscode.seedText(`D:/p${dir === '/' ? '' : dir}/.verilogviz.json`, JSON.stringify(table));
  }
  ext.activate(ctx() as never);
  await new Promise((r) => setTimeout(r, 0));
}

type Layer = { dir: string; exists: boolean; bindings?: Record<string, unknown>; bindingsTotal?: number; bindingsIncluded?: number; bindingsBytes?: number; capHit?: string | null };
type Out = { chain: Layer[]; truncated: boolean; droppedKeys: number };

async function readTables(args: Record<string, unknown>): Promise<Out> {
  const { executeTool } = await import('../../extension/src/toolRegistry');
  // R322/#195：res.readBindingTables 已摘 ui——mcp 才是这颗开着的面，测试腿跟着产品线走（套件腿⛔ 算人类入口）
  const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
  const r = await executeTool(ctx() as never, CALLER_AGENT, 'res.readBindingTables', args) as Out;
  return r;
}

/** 造一层表：n 颗键、每颗值长约 pad 字节（键名固定 4 字符 ⇒ 一颗条目 ≈ pad＋12 字节）。 */
const fatTable = (n: number, pad: number): { circuits: string[]; bindings: Record<string, string> } => ({
  circuits: [],
  bindings: Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${String(i).padStart(3, '0')}`, 'v'.repeat(pad)])),
});

describe('res.readBindingTables 的截断可解释性（#114）', () => {
  it('①键帽真的绑住那格：250 颗各 ~130B 越 32KB → 交回前 200 颗、说得出少了 50 颗、capHit=keys', async () => {
    await bootWith({ '/': fatTable(250, 130) });
    const out = await readTables({ doc: 'top.v' });
    const layer = out.chain.find((l) => l.exists)!;
    expect(out.truncated, '越帽却⛔ 标截断＝半份当全份').toBe(true);
    expect(out.droppedKeys, '顶层要说得出整条链少报几颗').toBe(50);
    expect(layer.bindingsTotal).toBe(250);
    expect(layer.bindingsIncluded).toBe(KEY_CAP);
    expect(layer.capHit, '这一格是键数帽先绑住（折半⛔ 该上场）').toBe('keys');
    expect(Object.keys(layer.bindings ?? {}).length).toBe(KEY_CAP);
    expect(layer.bindingsBytes, '这一层自己报的字节数必须真在帽内（报出来的数⛔ 是第二个谎）').toBeLessThanOrEqual(CAP_BYTES);
  });

  it('②旧形漏的那一格：3 颗各 20KB（键数没超 200）→ 折半到装得下，capHit=bytes', async () => {
    await bootWith({ '/': fatTable(3, 20000) });
    const out = await readTables({ doc: 'top.v' });
    const layer = out.chain.find((l) => l.exists)!;
    expect(layer.capHit, '只切到 200 键的旧形在这里交回 60KB 的回包＝帽是假的').toBe('bytes');
    expect(layer.bindingsIncluded).toBeLessThan(3);
    expect(out.droppedKeys).toBe(3 - (layer.bindingsIncluded ?? 0));
    expect(Buffer.byteLength(JSON.stringify(layer.bindings), 'utf8'), '帽一旦生效就必须真绑住回包').toBeLessThanOrEqual(CAP_BYTES);
  });

  it('③没截的层⛔ 被误伤：四颗字段照给、capHit 为 null、droppedKeys 为 0', async () => {
    await bootWith({ '/': { circuits: [], bindings: { a: 'adder.v', 'top.v::i1': 'b.v' } } });
    const out = await readTables({ doc: 'top.v' });
    expect(out.truncated).toBe(false);
    expect(out.droppedKeys).toBe(0);
    const layer = out.chain.find((l) => l.exists)!;
    expect([layer.bindingsTotal, layer.bindingsIncluded, layer.capHit]).toEqual([2, 2, null]);
  });

  it('④说得出是哪一层：根与子目录各一表，只有子目录被切', async () => {
    await bootWith({ '/': { circuits: [], bindings: { ok: 'x.v' } }, '/sub': fatTable(3, 20000) });
    const out = await readTables({ doc: 'sub/top.djs' });
    const root = out.chain.find((l) => l.dir === '/')!;
    const sub = out.chain.find((l) => l.dir === 'sub')!;
    expect(root.capHit).toBeNull();
    expect(sub.capHit).toBe('bytes');
    expect(out.droppedKeys, 'droppedKeys 只该算真被切那层的').toBe(3 - (sub.bindingsIncluded ?? 0));
    for (const l of out.chain.filter((x) => x.exists)) {
      expect(Buffer.byteLength(JSON.stringify(l.bindings), 'utf8'), `层 ${l.dir} 交回的正文越帽`).toBeLessThanOrEqual(CAP_BYTES);
    }
  });

  it('⑤缺档那层⛔ 发明字段（exists:false＝没表可读，别给一份看着像真的形状）', async () => {
    await bootWith({ '/': { circuits: [], bindings: {} } });
    const out = await readTables({ doc: 'deep/deeper/top.djs' });
    const absent = out.chain.filter((l) => !l.exists);
    expect(absent.length, '夹具没铺出多层链＝这颗⛔ 问到缺席那形').toBeGreaterThanOrEqual(2);
    for (const l of absent) {
      expect(l.bindingsTotal, '缺席的层被赋了"总共 0 颗"＝把没读到的说成读到了空的').toBeUndefined();
      expect(l.bindings).toBeUndefined();
    }
  });

  it('⑥描述里承诺的每颗键名必须真在回包里（文案与现场分家＝#150 那一族）', async () => {
    await bootWith({ '/': fatTable(3, 20000) });
    const out = await readTables({ doc: 'top.v' });
    const src = readFileSync(join(__dirname, '..', '..', 'extension', 'src', 'toolsDomain.ts'), 'utf8');
    const line = src.split('\n').find((l) => l.includes('单表帽 32KB／200 键'));
    expect(line, '那颗说明句改了写法＝这颗⛔ 再问不到（先改这里，别让它空转）').toBeTruthy();
    const promised = [...(line ?? '').matchAll(/`([a-zA-Z][A-Za-z0-9]*)`/g)].map((m) => m[1]);
    expect(promised.length, '说明句里一颗键名都没提到＝尺瞎').toBeGreaterThanOrEqual(4);
    const seen = new Set<string>(Object.keys(out));
    for (const l of out.chain) for (const k of Object.keys(l)) seen.add(k);
    const absent = promised.filter((k) => !seen.has(k));
    expect(absent, `说明句承诺了而回包⛔ 有：${absent.join(', ')}`).toEqual([]);
  });
});
