// ============================================================================
// 生命周期长跑（2026-11-08 深测续扫 T2，调度线点单「扩展宿主长跑」）：
// 既有 soakSuite 只打工具层（executeTool 混合枪）；本套件补**生命周期四面**——
//   ① 文件 watcher 链：改文件 → 重编译 handler（recompileOnExternalChange）＋树刷新重读
//      （⛔ 走 activate：它拉 webview 造板，headless 测试宿主非泄漏面反而引入噪音——
//      watcher 的「事件→handler」接线是 VS Code 的事，泄漏面在我们的 handler 链）；
//   ② 定时器/审计面：executeTool 自带审计 churn＋周期 flushAudit（5s 缓冲定时器真跑）；
//   ③ MCP 桥：真管起桥，逐枪 client 连/断（liveConns 进出 churn——agent 会话在扩展壳的
//      真身就是桥连接，R344 起扩展壳无 agent 运行时）；
//   ④ 开关工程：逐窗模拟换工程清场（resetProjectTools＋resetCompilePanelForRootSwitch＋
//      loadUserToolsAtStartup 重装）——extension.ts 换工程监听的原班函数。
// 泄漏签名＝句柄/资源单调爬（GC 管不了 OS 句柄）；内存锯齿正常、单调爬才是病。
// 采样同 soakSuite（RSS/heap/gc 地板/handles/resources/timers）＋桥 conns＋userTools 颗数。
// ============================================================================
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as net from 'node:net';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { executeTool, newTraceId } from '../toolRegistry';
import { CALLER_AGENT, startMcpBridge, pipeNameFor, bridgeSnapshot } from '../mcpBridge';
import { auditToolCall, flushAudit } from '../apiAudit';
import { compileAndShow, recompileOnExternalChange, resetCompilePanelForRootSwitch, lastJobInfo } from '../compilePanel';
import { ModuleTree } from '../trees';
import { resetProjectTools, listUserTools } from '../userTools';
import { loadUserToolsAtStartup } from '../toolsDomain';
import { registerFilesystemTools } from '../toolsFs';
import { registerDomainTools } from '../toolsDomain';
import { registerShellTools } from '../toolsShell';
import { registerRpcTools } from '../dispatch';
import { appendHostLog } from '../dispatch';
import { watcherGlobs } from '../verilogDomain';

interface Sample {
  iter: number; ms: number;
  rssMB: number; heapUsedMB: number; heapUsedGcMB: number; heapTotalMB: number; externalMB: number;
  handles: number; resources: number; timers: number;
  bridgeConns: number; userTools: number; jobEntry: string;
}

const resultsPath = process.env.VV_REAL_RESULTS || path.join(os.tmpdir(), 'vv-soak-lifecycle-results.json');
const ITERS = Number(process.env.VV_SOAK_ITERS ?? 800);
const WINDOW = Number(process.env.VV_SOAK_WINDOW ?? 100);
const HANDLE_GROW_CAP = Number(process.env.VV_SOAK_HANDLE_CAP ?? 50);

function sampleHandles(): { handles: number; resources: number; timers: number } {
  const p = process as unknown as {
    getActiveResources?: () => unknown[];
    _getActiveHandles?: () => unknown[];
  };
  const resources = typeof p.getActiveResources === 'function' ? p.getActiveResources() : [];
  const handles = typeof p._getActiveHandles === 'function' ? p._getActiveHandles() : [];
  const timers = resources.filter((r) => (r as { constructor?: { name?: string } })?.constructor?.name === 'Timeout').length;
  return { handles: handles.length, resources: resources.length, timers };
}

/** MCP 桥 client 一枪（连→sys.ping→断；回包等到了才走——连不上的失败枪要计数） */
function pipeShot(pipe: string, timeoutMs = 5000): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.connect(pipe);
    const timer = setTimeout(() => { s.destroy(); resolve(false); }, timeoutMs);
    let buf = Buffer.alloc(0);
    s.once('error', () => { clearTimeout(timer); resolve(false); });
    s.on('data', (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      if (buf.indexOf(0x0a) < 0) return;
      clearTimeout(timer);
      let ok = false;
      try { ok = (JSON.parse(buf.subarray(0, buf.indexOf(0x0a)).toString('utf8')) as { ok?: boolean }).ok === true; } catch { /* 坏包＝失败枪 */ }
      s.destroy();
      resolve(ok);
    });
    s.on('connect', () => s.write(JSON.stringify({ id: 1, tool: 'sys.ping', args: {} }) + '\n'));
  });
}

export async function run(): Promise<void> {
  registerFilesystemTools();
  registerDomainTools();
  registerShellTools();
  registerRpcTools();
  const wsUri = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!wsUri) throw new Error('lifecycle soak 需要工作区');
  const root = wsUri.fsPath;
  const ctx = {
    subscriptions: [] as Array<{ dispose(): void }>,
    extensionUri: vscode.Uri.file(path.dirname(root)),
    extensionPath: path.dirname(root),   // apiSurface/工具档读它（extensionHost 同款教训：⛔ 缺这颗）
    globalStorageUri: vscode.Uri.file(path.join(os.tmpdir(), 'vv-soak-lc-globalstorage')),
    extensionMode: vscode.ExtensionMode.Production,
  } as unknown as vscode.ExtensionContext;

  // ① 编译面就位（泵要 lastJob）：fake 面板记录桩（postMessage 恒成——泄漏面在队列/状态不在板）
  const posted: unknown[] = [];
  const fakePanel = { webview: { postMessage: async (m: unknown) => { posted.push(m); if (posted.length > 4) posted.shift(); return true; } } };
  const ensurePanel = (async () => fakePanel) as never;
  const topUri = vscode.Uri.joinPath(wsUri, 'top.v');

  // watcher 注册面镜像 activate（一次性挂在基线里——它们的句柄进首样， churn 不归我们）
  for (const glob of [...watcherGlobs(), '**/.verilogviz.json']) {
    const w = vscode.workspace.createFileSystemWatcher(glob);
    w.onDidChange(() => { /* 生产 handler＝refreshAllTrees＋recompileOnExternalChange，下面逐枪直调 */ });
    ctx.subscriptions.push(w);
  }

  // ③ MCP 桥真起（agent 会话面）
  const bridgeDisp = await startMcpBridge(ctx);
  if (bridgeDisp) ctx.subscriptions.push(bridgeDisp);
  const pipe = pipeNameFor(root);

  await compileAndShow(ctx, topUri, ensurePanel);

  const t0 = Date.now();
  const samples: Sample[] = [];
  const gcFn = (global as { gc?: () => void }).gc;
  const v8 = await import('node:v8');
  const snapPrefix = process.env.VV_SOAK_SNAPSHOT ?? '';
  const SNAP_AT = Number(process.env.VV_SOAK_SNAP_AT ?? Math.floor(ITERS * 0.6));
  const snap = (tag: string): string => {
    if (!snapPrefix) return '';
    gcFn?.();
    const f = `${snapPrefix}-${tag}.heapsnapshot`;
    v8.writeHeapSnapshot(f);
    return f;
  };
  const take = (iter: number): void => {
    const m = process.memoryUsage();
    gcFn?.();
    const mg = process.memoryUsage();
    samples.push({
      iter, ms: Date.now() - t0,
      rssMB: +(m.rss / 1048576).toFixed(1),
      heapUsedMB: +(m.heapUsed / 1048576).toFixed(1),
      heapUsedGcMB: +(mg.heapUsed / 1048576).toFixed(1),
      heapTotalMB: +(m.heapTotal / 1048576).toFixed(1),
      externalMB: +(m.external / 1048576).toFixed(1),
      ...sampleHandles(),
      bridgeConns: bridgeSnapshot().conns,
      userTools: listUserTools().length,
      jobEntry: lastJobInfo()?.entry ?? '(none)',
    });
  };
  take(0);
  let failed = 0;
  const snapFiles: string[] = [];
  const moduleTree = new ModuleTree();

  for (let i = 1; i <= ITERS; i++) {
    // ① 改文件（watcher 面的驱动源——真盘真写，watcher 事件由 VS Code 投递）
    fs.writeFileSync(path.join(root, 'top.v'), `module top(input wire x, output wire y); wire s; adder a1(.x(x), .y(s)); assign y = s; // rev ${i}\nendmodule\n`);
    // ① watcher handler 链（重编译泵＋树刷新重读；树每 10 枪一次＝它是贵活但⛔ 主导时长）
    try { await recompileOnExternalChange(ctx, topUri, ensurePanel); } catch { failed++; }
    if (i % 10 === 0) { try { await moduleTree.getChildren(); } catch { failed++; } }
    // ② 审计 churn（executeTool 自带落账＋缓冲定时器真跑；周期催 flush）
    try { await executeTool(ctx, CALLER_AGENT, 'sys.getStatus', {}); } catch { failed++; }
    if (i % 50 === 0) { try { await flushAudit(ctx); } catch { failed++; } }
    else if (i % 7 === 0) auditToolCall(ctx, { ref: 'soak.tick', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 0, args: {}, note: 'lifecycle tick', traceId: newTraceId() });
    // ③ MCP client churn（连→ping→断）
    if (!(await pipeShot(pipe))) failed++;
    // ④ 换工程清场（逐窗一次；清完重灌＝生产监听的原班序列）＋重立编译锚
    if (i % WINDOW === 0) {
      resetProjectTools();
      resetCompilePanelForRootSwitch();
      await loadUserToolsAtStartup(root, appendHostLog);
      await compileAndShow(ctx, topUri, ensurePanel);
    }
    if (i === SNAP_AT) { const f = snap('a'); if (f) snapFiles.push(f); }
    if (i % WINDOW === 0) take(i);
  }

  const first = samples[0];
  const last = samples[samples.length - 1];
  const b = snap('b'); if (b) snapFiles.push(b);
  const handleGrowth = last.handles - first.handles;
  const resourceGrowth = last.resources - first.resources;
  // 桥 conns 收尾必须归 0（client 全断了——不归 0＝连接收尸漏）；userTools 同颗数（清场重装 ⛔ 叠）
  const connsLeaked = last.bridgeConns !== 0;
  const toolsGrew = last.userTools !== first.userTools;
  const ok = handleGrowth <= HANDLE_GROW_CAP && resourceGrowth <= HANDLE_GROW_CAP && failed === 0 && !connsLeaked && !toolsGrew;
  const payload = {
    ok, iters: ITERS, window: WINDOW, failedCalls: failed,
    handleGrowth, resourceGrowth, handleCap: HANDLE_GROW_CAP,
    connsLeaked, toolsGrew,
    rssGrowthMB: +(last.rssMB - first.rssMB).toFixed(1),
    gcFloorGrowthMB: +(last.heapUsedGcMB - first.heapUsedGcMB).toFixed(1),
    gcAvailable: !!gcFn, snapshotFiles: snapFiles,
    samples,
  };
  fs.writeFileSync(resultsPath, JSON.stringify(payload, null, 1));
  fs.writeFileSync(resultsPath + '.done', 'done');
  if (!ok) throw new Error(`lifecycle soak 泄漏签名：handles ${first.handles}→${last.handles}（+${handleGrowth}）resources ${first.resources}→${last.resources}（+${resourceGrowth}）conns尾=${last.bridgeConns} userTools ${first.userTools}→${last.userTools} 失败枪 ${failed}`);
}
