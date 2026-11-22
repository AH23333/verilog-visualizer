/**
 * 扩展壳性能基线（2026-11-07，调度线 queue-3）——**只打数⛔ 断言**（分布与尾巴，⛔ 平均值独断；
 * 数字随机器漂，断言必成 CI 抖动源——C6 同款纪律）。
 * 口径先说清（⛔ 当线上数读）：桩内内存 fs＝**算法侧下界**（零磁盘零 IPC 零 webview）；
 * 激活构成＝模块 import＋activate()；工具往返＝handleMcpLine 进程内（闸链全真，管道 IPC 不在内）。
 * @vitest-environment node
 */
import { describe, it, expect, vi } from 'vitest';

type Stub = typeof import('./vscodeApiStub');
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';

function stats(xs: number[]): { n: number; p50: number; p95: number; max: number } {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(s.length * p))];
  const r = (n: number) => Math.round(n * 100) / 100;
  return { n: s.length, p50: r(q(0.5)), p95: r(q(0.95)), max: r(s[s.length - 1]) };
}
const fmt = (label: string, xs: number[]): string => {
  const s = stats(xs);
  return `${label.padEnd(34)} n=${String(s.n).padStart(3)} p50=${String(s.p50).padStart(8)}ms p95=${String(s.p95).padStart(8)}ms max=${String(s.max).padStart(8)}ms`;
};

describe('扩展壳性能基线（打数⛔ 断言）', () => {
  // ⛔ 吃 vitest 那颗 5s 默认帽：五拍每拍都 `vi.resetModules()` 重 import 整颗扩展 bundle（transform
  //   在这一档最贵）。读数＝单跑 1369ms／全量并跑整档 16324ms（2026-11-22 现测）。本格⛔ 断言只打数，
  //   帽纯粹是仪器前置，故给到 20s；真要治本＝降 transform 重复成本，另案登记（见 CHANGELOG 本批）。
  it('激活构成：import＋activate ×5', { timeout: 20000 }, async () => {
    const rows: string[] = [];
    for (let i = 0; i < 5; i++) {
      vi.resetModules();
      const vscode = await import('vscode') as unknown as Stub;
      vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }] });
      const t0 = performance.now();
      const ext = await import('../../extension/src/extension');
      const t1 = performance.now();
      const ctx = { subscriptions: [] as any[], extensionUri: vscode.Uri.file(EXT_DIR), globalStorageUri: vscode.Uri.file(GLOBAL_HOME), extensionMode: 1 };
      ext.activate(ctx as any);
      const t2 = performance.now();
      rows.push(`  activate#${i}  import=${(t1 - t0).toFixed(1)}ms  activate=${(t2 - t1).toFixed(1)}ms  计=${(t2 - t0).toFixed(1)}ms`);
    }
    console.log(`\n[perf·激活构成（桩）]\n${rows.join('\n')}`);
    expect(true).toBe(true);
  });

  it('工具往返分布（handleMcpLine 进程内 ×40/颗）', async () => {
    vi.resetModules();
    const vscode = await import('vscode') as unknown as Stub;
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }] });
    vscode.seedText('D:/p/.vv/keep.txt', 'x');
    vscode.seedText('D:/p/top.v', 'module top; adder a1(); endmodule\n');
    vscode.seedText('D:/p/adder.v', 'module adder; endmodule\n');
    vscode.seedText('D:/p/demo/x.djs', '{"cells":[]}');
    vscode.seedText('D:/p/.verilogviz.json', JSON.stringify({ circuits: ['demo/x.djs'], bindings: { 'top.v::a1': 'adder.v' } }));
    (await import('../../extension/src/toolsFs')).registerFilesystemTools();
    (await import('../../extension/src/toolsDomain')).registerDomainTools();
    (await import('../../extension/src/dispatch')).registerRpcTools();
    const { handleMcpLine } = await import('../../extension/src/mcpBridge');
    const ctx = () => ({ subscriptions: [] as any[], extensionUri: vscode.Uri.file(EXT_DIR), globalStorageUri: vscode.Uri.file(GLOBAL_HOME), extensionMode: 1 });
    const line = async (tool: string, args: Record<string, unknown>, id: number) =>
      handleMcpLine(ctx() as any, JSON.stringify({ id, tool, args }));

    const CASES: Array<[string, Record<string, unknown>]> = [
      ['sys.ping', {}], ['sys.listTools', {}], ['sys.selfCheck', {}],
      ['bindings.get', {}], ['res.listProject', {}], ['res.readBindingTables', {}],
      ['res.searchProject', { query: 'adder' }], ['graph.read', { path: 'demo/x.djs' }],
      ['compile.closure', { uri: 'D:/p/top.v' }], ['sys.describeTool', { tool: 'fs.rename', args: {} }],
    ];
    const out: string[] = [];
    for (const [tool, args] of CASES) {
      const xs: number[] = [];
      for (let i = 0; i < 40; i++) {
        const t0 = performance.now();
        const r = await line(tool, args, i + 1);
        xs.push(performance.now() - t0);
        if (i === 0 && !JSON.parse(r).ok) throw new Error(`${tool} 没走通：${r.slice(0, 200)}`);
      }
      out.push(fmt(`  ${tool}`, xs));
    }
    console.log(`\n[perf·工具往返（桩内进程，40 发/颗）]\n${out.join('\n')}`);
    expect(true).toBe(true);
  }, 120000);

  it('大工程扫描：3000 档（500 目录 × 6）', async () => {
    vi.resetModules();
    const vscode = await import('vscode') as unknown as Stub;
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }] });
    for (let d = 0; d < 500; d++) {
      for (let f = 0; f < 6; f++) {
        vscode.seedText(`D:/p/mod/d${d}/f${f}.v`, `module f${d}_${f}; endmodule\n`);
      }
    }
    (await import('../../extension/src/toolsFs')).registerFilesystemTools();
    (await import('../../extension/src/toolsDomain')).registerDomainTools();
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const ctx = { subscriptions: [] as any[], extensionUri: vscode.Uri.file(EXT_DIR), globalStorageUri: vscode.Uri.file(GLOBAL_HOME), extensionMode: 1 };
    const CALLER = { surface: 'mcp', subject: 'agent', interactive: false } as const;

    const run = async <T>(label: string, fn: () => Promise<T>): Promise<string> => {
      const xs: number[] = [];
      for (let i = 0; i < 5; i++) { const t0 = performance.now(); await fn(); xs.push(performance.now() - t0); }
      return fmt(`  ${label}`, xs);
    };
    const rows: string[] = [];
    rows.push(await run('res.listProject（走树）', () => executeTool(ctx as never, CALLER, 'res.listProject', {})));
    rows.push(await run('res.searchProject（adder）', () => executeTool(ctx as never, CALLER, 'res.searchProject', { query: 'adder' })));
    rows.push(await run('sys.selfCheck（全账一枪）', () => executeTool(ctx as never, CALLER, 'sys.selfCheck', {})));
    console.log(`\n[perf·大工程扫描（3000 档/500 目录，桩）]\n${rows.join('\n')}`);
    expect(true).toBe(true);
  }, 120000);
});
