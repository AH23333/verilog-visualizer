// ============================================================================
// 真宿主长跑稳定性（`--extensionTestsPath` 通道，2026-11-07 调度线）：
// 几千次工具调用连续打，逐窗采样**进程真相**（RSS/heap/活动句柄/活动资源/定时器），
// 泄漏签名＝句柄/资源单调爬（GC 管不了 OS 句柄）；内存锯齿正常、单调爬才是病。
// 只量不裁？——⛔：句柄增长有**硬帽**（末-初 > CAP ⇒ 结果红），内存曲线报人读。
// 纪律同 realSuite：⛔ modal（审批族不进 mix）；结果写 VV_REAL_RESULTS（.done 哨兵）。
// ============================================================================
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { executeTool } from '../toolRegistry';
import { CALLER_AGENT } from '../mcpBridge';
import { registerFilesystemTools } from '../toolsFs';
import { registerDomainTools } from '../toolsDomain';
import { registerShellTools } from '../toolsShell';
import { registerRpcTools } from '../dispatch';

interface Sample {
  iter: number; ms: number;
  rssMB: number; heapUsedMB: number; heapUsedGcMB: number; heapTotalMB: number; externalMB: number;
  handles: number; resources: number; timers: number;
  p50ms: number; maxMs: number;
}

const resultsPath = process.env.VV_REAL_RESULTS || path.join(os.tmpdir(), 'vv-soak-results.json');
const ITERS = Number(process.env.VV_SOAK_ITERS ?? 3000);
const WINDOW = Number(process.env.VV_SOAK_WINDOW ?? 250);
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

export async function run(): Promise<void> {
  registerFilesystemTools();
  registerDomainTools();
  registerShellTools();
  registerRpcTools();
  const wsUri = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!wsUri) throw new Error('soak 需要工作区');
  const root = wsUri.fsPath;
  const ctx = {
    subscriptions: [],
    extensionUri: vscode.Uri.file(path.dirname(root)),
    globalStorageUri: vscode.Uri.file(path.join(os.tmpdir(), 'vv-soak-globalstorage')),
    extensionMode: vscode.ExtensionMode.Production,
  } as unknown as vscode.ExtensionContext;

  // 混合枪：读族为主（长跑的常客），插一颗状态读（selfCheck＝审计+契约两读）
  // VV_SOAK_SOLO='sys.ping' ⇒ 只打一颗（内存爬升的归责定位：混合枪爬了，单枪还爬不爬）
  const mix: Array<[string, Record<string, unknown>]> = [
    ['sys.ping', {}],
    ['sys.listTools', {}],
    ['res.listProject', {}],
    ['res.readProjectFile', { path: 'top.v' }],
    ['bindings.get', {}],
    ['sys.getStatus', {}],
    ['sys.describeTool', { tool: 'fs.rename', args: {} }],
    ['sys.selfCheck', {}],
    ['res.readBindingTables', {}],
    ['graph.read', { path: 'main.djs' }],
  ].filter((e): e is [string, Record<string, unknown>] => !process.env.VV_SOAK_SOLO || e[0] === process.env.VV_SOAK_SOLO);

  const t0 = Date.now();
  const samples: Sample[] = [];
  let lat: number[] = [];
  // ② 判据两件套：全 gc 后的 heapUsed（**真滞留**）⇔ RSS/heapTotal（**含碎片**）——
  //  地板平而总量爬＝短命对象卡碎片；地板同速率爬＝真滞留。快照对（VV_SOAK_SNAPSHOT=前缀）给滞留者指名。
  const gcFn = (global as { gc?: () => void }).gc;
  const v8 = await import('node:v8');
  const snapPrefix = process.env.VV_SOAK_SNAPSHOT ?? '';
  const SNAP_AT = Number(process.env.VV_SOAK_SNAP_AT ?? 2000);
  const snap = (tag: string): string => {
    if (!snapPrefix) return '';
    gcFn?.();
    const f = `${snapPrefix}-${tag}.heapsnapshot`;
    v8.writeHeapSnapshot(f);
    return f;
  };
  const take = (iter: number): void => {
    lat.sort((a, b) => a - b);
    const m = process.memoryUsage();
    gcFn?.();
    const mg = process.memoryUsage();
    const h = sampleHandles();
    samples.push({
      iter, ms: Date.now() - t0,
      rssMB: +(m.rss / 1048576).toFixed(1),
      heapUsedMB: +(m.heapUsed / 1048576).toFixed(1),
      heapUsedGcMB: +(mg.heapUsed / 1048576).toFixed(1),
      heapTotalMB: +(m.heapTotal / 1048576).toFixed(1),
      externalMB: +(m.external / 1048576).toFixed(1),
      ...h,
      p50ms: lat.length ? lat[Math.floor(lat.length / 2)] : 0,
      maxMs: lat.length ? lat[lat.length - 1] : 0,
    });
    lat = [];
  };
  take(0);
  let failed = 0;
  const snapFiles: string[] = [];
  for (let i = 1; i <= ITERS; i++) {
    const [tool, args] = mix[i % mix.length];
    const c0 = Date.now();
    try { await executeTool(ctx, CALLER_AGENT, tool, args); } catch { failed++; }
    lat.push(Date.now() - c0);
    if (i === SNAP_AT) { const f = snap('a'); if (f) snapFiles.push(f); }
    if (i % WINDOW === 0) take(i);
  }
  const first = samples[0];
  const last = samples[samples.length - 1];
  const b = snap('b'); if (b) snapFiles.push(b);
  const handleGrowth = last.handles - first.handles;
  const ok = handleGrowth <= HANDLE_GROW_CAP && failed === 0;
  const payload = {
    ok, iters: ITERS, window: WINDOW, failedCalls: failed,
    handleGrowth, handleCap: HANDLE_GROW_CAP,
    rssGrowthMB: +(last.rssMB - first.rssMB).toFixed(1),
    gcFloorGrowthMB: +(last.heapUsedGcMB - first.heapUsedGcMB).toFixed(1),
    gcAvailable: !!gcFn, snapshotFiles: snapFiles,
    samples,
  };
  fs.writeFileSync(resultsPath, JSON.stringify(payload, null, 1));
  fs.writeFileSync(resultsPath + '.done', 'done');
  if (!ok) throw new Error(`soak 泄漏签名：handles ${first.handles}→${last.handles}（+${handleGrowth}，帽 ${HANDLE_GROW_CAP}），失败枪 ${failed}`);
}
