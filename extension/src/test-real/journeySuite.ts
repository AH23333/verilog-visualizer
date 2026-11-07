// ============================================================================
// 用户旅程·车内驱动（2026-11-07 调度线③）：DOM 渲染面被「out/ 半编译」堵死（台账 §十七），
// 命令层旅程照走——20 颗命令在真宿主里真执行，逐颗记 成败/耗时/错误原文/盘侧证据。
// 纪律：交互枪（输入框/确认框/原生对话框＝用户位）标 `skip`⛔ 硬等；结果写 VV_REAL_RESULTS。
// ============================================================================
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { registerFilesystemTools } from '../toolsFs';
import { registerDomainTools } from '../toolsDomain';
import { registerShellTools } from '../toolsShell';
import { registerRpcTools } from '../dispatch';

interface JourneyStep { cmd: string; ok: boolean; ms: number; error?: string; evidence?: string }

const resultsPath = process.env.VV_REAL_RESULTS || path.join(os.tmpdir(), 'vv-journey-results.json');

export async function run(): Promise<void> {
  registerFilesystemTools();
  registerDomainTools();
  registerShellTools();
  registerRpcTools();
  const wsUri = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!wsUri) throw new Error('journey 需要工作区');
  const root = wsUri.fsPath;
  const steps: JourneyStep[] = [];

  const beat = async (cmd: string, args: unknown[] = [], evidence?: () => string | undefined): Promise<void> => {
    const t0 = Date.now();
    const rec: JourneyStep = { cmd, ok: true, ms: 0 };
    try {
      await Promise.race([
        vscode.commands.executeCommand(cmd, ...args),
        new Promise((_, rej) => setTimeout(() => rej(new Error('12s 无响应（挂起＝无响应那一族）')), 12000)),
      ]);
    } catch (e) { rec.ok = false; rec.error = String(e instanceof Error ? e.message : e).slice(0, 240); }
    rec.ms = Date.now() - t0;
    if (evidence) { try { const ev = evidence(); if (ev) rec.evidence = ev; } catch { /* 证据尽力 */ } }
    steps.push(rec);
  };
  const fileExists = (rel: string) => () => fs.existsSync(path.join(root, rel)) ? `盘上 ${rel} 在场` : undefined;

  // 编辑现场先就位（编译/导出那族吃活动编辑器）
  const topDoc = await vscode.workspace.openTextDocument(vscode.Uri.file(path.join(root, 'top.v')));
  await vscode.window.showTextDocument(topDoc);

  await beat('verilogViz.initProject', [], fileExists('.vv'));
  await beat('verilogViz.compileAndShow', [], () => (vscode.window.visibleTextEditors.length ? '编辑器在现场' : undefined));
  await beat('verilogViz.sim.togglePause');
  await beat('verilogViz.sim.stepOnce');
  await beat('verilogViz.exportSvg');
  await beat('verilogVisualizer.refreshTrees');
  await beat('verilogVisualizer.revealProjectDir');
  const topArg = [vscode.Uri.file(path.join(root, 'top.v'))];
  await beat('verilogViz.duplicateFile', topArg, fileExists('top (2).v'));
  await beat('verilogViz.copyPath', topArg);
  await beat('verilogViz.revealInOS', topArg);
  await beat('verilogViz.togglePartRole', topArg);
  await beat('verilogViz.bindParts', topArg);
  await beat('verilogViz.auditBindings', topArg);
  await beat('verilogViz.completeBindings', topArg);
  await beat('verilogViz.materializeBindings', topArg);
  await beat('verilogViz.openBindingConfig', topArg);
  const djsArg = [vscode.Uri.file(path.join(root, 'demo', 'mini.djs'))];
  await beat('verilogViz.openDoc', djsArg);
  await beat('verilogViz.duplicateFolder', [vscode.Uri.file(path.join(root, 'demo'))], fileExists('demo 副本'));
  await beat('verilogViz.auditFlush');

  const skipped = [
    'verilogViz.newVerilogFile／newSandboxFile／newSandboxFolder／renameFile／moveTo（输入框＝用户位）',
    'verilogViz.openExamples（QuickPick 示例卡＝用户位——车内驱动 12s 超时会把它误报成挂起）',
    'verilogViz.deleteFile（确认 modal＝用户位）',
    'verilogViz.importFiles／importVerilogFiles／importSandboxFiles（原生文件对话框＝OS 位）',
    'verilogViz.uninstallUserTool（无已装 user 工具）',
  ];
  const payload = {
    ok: steps.every((s) => s.ok),
    steps, skipped,
    auditDir: fs.existsSync(path.join(root, '.vv', 'audit')),
  };
  fs.writeFileSync(resultsPath, JSON.stringify(payload, null, 1));
  fs.writeFileSync(resultsPath + '.done', 'done');
  if (!payload.ok) throw new Error(`旅程 ${steps.filter((s) => !s.ok).length} 颗红`);
}
