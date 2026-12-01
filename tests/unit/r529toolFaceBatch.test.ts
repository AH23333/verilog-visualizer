// @vitest-environment node
// ============================================================================
// R529（20 号档·2026-11-21）「工具面批」判据（X4/X5/X7/X8）：
//  · X4：fs.delete 双份全量快照读——approvalWhen 预检与 handler 留版本是同一发
//    executeTool 里的两遍读盘（双倍读＋读间漂移窗）；单槽备忘共享一次收集。
//  · X5：fs.import exts 的 CSV 串容错支是死支——badTypePaths 类型闸在 handler 前
//    把串形拒成 BAD_ARGS（schema type:'array'），死支留着＝注释骗下一颗读的人（R262）。
//  · X7：toolsShell 五处实现体自拒裸 throw new Error——执行器把裸抛折成 HANDLER_ERROR
//    （「工具内部炸了」），五处全是「调用方实参/意图问题」＝归责全顶了缸；换装 ToolError。
//  · X8：ENOBUFS 谎报——maxBuffer 溢出拒形（code:'ENOBUFS' 串＋killed:true）被旧形
//    念成 exitCode:-1＋timedOut:true＝「跑超时了」；execFailReply 三形分清。
// ============================================================================
import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

type Stub = typeof import('./vscodeApiStub');
let vscode: Stub;

const ROOT = 'D:/r529';
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';
const PROD = 1;   // 与 vscode.ExtensionMode.Production 同值

beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine();
});

const ctx = () => ({
  subscriptions: [] as any[],
  extensionUri: vscode.Uri.file(EXT_DIR),
  extensionPath: EXT_DIR,
  globalStorageUri: vscode.Uri.file(GLOBAL_HOME),
  extensionMode: PROD,
});

/** 起一次宿主＋放干装载（extensionHost.test.ts 同款顺序：清场→铺盘→activate→放干）。 */
async function boot(opts: { folders?: string[], seed?: Record<string, string> } = {}) {
  process.env.VV_MCP = 'off';
  const ext = await import('../../extension/src/extension');
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
  vscode.resetMachine({
    workspaceFolders: (opts.folders ?? [ROOT]).map((f, i) => ({ uri: vscode.Uri.file(f), name: f, index: i })),
  });
  for (const [p, text] of Object.entries(opts.seed || {})) vscode.seedText(p, text);
  ext.activate(ctx() as any);
  await new Promise((r) => setTimeout(r, 30));
  return ext;
}

/** 源码钉防注释逃逸：先剥行注释再钉（变异验证实证：调用被 `//` 注掉时裸 toMatch 照样命中） */
const noLineComments = (s: string) => s.replace(/^[ \t]*\/\/.*$/gm, '');
const srcOf = (rel: string) => fs.readFileSync(path.resolve(__dirname, rel), 'utf8');

const agent = { surface: 'mcp' as const, subject: 'agent', interactive: false };

describe('X4：fs.delete 单槽备忘——预检与留版共享一次收集', () => {
  it('工程内免弹删除：目标恰被全量读 1 遍（修前＝approvalWhen＋handler 各一遍＝2）且留版本体真落槽', async () => {
    await boot({ seed: { [`${ROOT}/a.v`]: 'module a; endmodule' } });
    const spy = vi.spyOn(vscode.workspace.fs, 'readFile');
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const r = await executeTool(ctx() as any, agent, 'fs.delete', { uri: `${ROOT}/a.v` }) as { ok: boolean; snapshot: number };
    expect(r.ok).toBe(true);
    expect(r.snapshot, '留版槽号＝快照网真罩住了这枪（复用≠跳过留版）').toBe(1);
    const targetReads = spy.mock.calls.filter((c) => String(c[0]?.path ?? '').toLowerCase().endsWith('/a.v')).length;
    expect(targetReads, '同一发 executeTool 里目标被读的遍数：修前＝2（预检＋留版各一遍全量读）').toBe(1);
    const snap = new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.file(`${ROOT}/.vv/snapshots/1/a.v`)));
    expect(snap, '预检收的那份字节真进了槽（备忘复用⛔ 折成没留版）').toBe('module a; endmodule');
    spy.mockRestore();
  });

  it('回退臂：无备忘直调 snapshotBeforeDelete＝现收集照落槽（并发/旁路⛔ 谎报快照）', async () => {
    await boot({ seed: { [`${ROOT}/b.v`]: 'module b; endmodule' } });
    const { snapshotBeforeDelete } = await import('../../extension/src/snapshots');
    const shot = await snapshotBeforeDelete(vscode.Uri.file(`${ROOT}/b.v`));
    expect(shot.seq, '键不中/无槽＝回退旧形现收集（单槽备忘只是快路，不是唯一路）').toBe(1);
    expect(shot.degraded).toBeNull();
  });
});

describe('X5：fs.import exts 死支摘除', () => {
  it('源码钉：CSV 串容错支灭绝＋正形在（类型闸拒串形在前，死支注释⛔ 骗人）', () => {
    const src = noLineComments(srcOf('../../extension/src/toolsFs.ts'));
    expect(src, 'CSV 支复辟＝又在实现里养一颗类型闸之外够不着的死支').not.toContain("String(a.exts).split(',')");
    expect(src, '「或 csv 串」那句实话注释跟着死支一起走（R262）').not.toContain('或 csv 串');
    expect(src, '正形＝只认 JSON 数组（agent 正形态；非数组在 handler 前已被类型闸拒）')
      .toContain('const exts = Array.isArray(a.exts) ? a.exts.map(String) : undefined;');
  });
});

describe('X7：toolsShell 裸抛灭绝（归责正向）', () => {
  it('源码钉：五处实现体自拒全是 ToolError，裸 throw new Error 零残留', () => {
    const src = noLineComments(srcOf('../../extension/src/toolsShell.ts'));
    expect(src, '裸 Error 复辟＝执行器把它折成 HANDLER_ERROR（「工具内部炸了」顶了「实参问题」的缸）')
      .not.toContain('throw new Error(');
    // 五张脸逐张点名（消息原样——既有行为格的 /API_BAD_ARGS|API_BAD_REQUEST/ 消息钉不破）
    expect(src).toContain("throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] sys.exec：command 不能为空");
    expect(src).toContain("throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] sys.runTests：suite 只认");
    expect(src).toContain("throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] sys.runTests：filter 只认");
    expect(src).toContain("throw new ToolError('BAD_REQUEST', '[API_BAD_REQUEST] sys.runTests：filter 碰");
    expect(src).toContain("throw new ToolError('BAD_REQUEST', `[API_BAD_REQUEST] sys.runTests：${suite === 'cargo' ? 'src-tauri 无 Cargo.toml' : '工程根无 package.json'}（无测试面）`");
  });
});

describe('X8：ENOBUFS 谎报修正（execFailReply 三形）', () => {
  it('溢出形：exitCode=null＋timedOut:false＋truncated:true（修前＝-1/timedOut:true 的「超时」谎）', async () => {
    const { execFailReply } = await import('../../extension/src/toolsShell');
    const r = execFailReply({ code: 'ENOBUFS', killed: true, stdout: 'x'.repeat(9000), stderr: 'boom' }, Date.now() - 5);
    expect(r.exitCode, '溢出＝没走到退出码那一步——null 也是真话（⛔ -1 顶包）').toBeNull();
    expect(r.timedOut, 'killed:true 是 maxBuffer 溢出杀的，⛔ 念成超时').toBe(false);
    expect(r.truncated, '输出远超头尾帽＝截断是唯一真话').toBe(true);
    expect(r.stdout.includes('中间省略'), '头尾帽照给（溢出≠没输出）').toBe(true);
    expect(r.tail).toBe('boom');
    expect(r.exitMs).toBeGreaterThanOrEqual(5);
  });

  it('真超时形与普通失败形原样保留（killed→-1/timedOut:true；数字码透传）', async () => {
    const { execFailReply } = await import('../../extension/src/toolsShell');
    const t = execFailReply({ killed: true, code: undefined, stdout: 'partial', stderr: '' }, Date.now());
    expect(t.exitCode, 'killTree 收树＝超时脸由这颗 closure 定（X6 语义不变）').toBe(-1);
    expect(t.timedOut).toBe(true);
    const n = execFailReply({ killed: false, code: 3, stdout: 'out', stderr: 'err' }, Date.now());
    expect(n.exitCode, '非零退出码原样透传').toBe(3);
    expect(n.timedOut).toBe(false);
    expect(n.truncated).toBe(false);
    expect(n.tail).toBe('err');
  });

  it('源码钉：sys.exec／sys.runTests 两 catch 支共吃 execFailReply（⛔ 各写一套形状分岔）', () => {
    const src = noLineComments(srcOf('../../extension/src/toolsShell.ts'));
    expect(src, 'sys.exec 失败支（rollback 随回包另拼）').toContain('return { ...execFailReply(err, t0), rollback };');
    expect(src, 'sys.runTests 失败支（无 rollback——测试不改工程）').toContain('return execFailReply(err, t0);');
  });
});
