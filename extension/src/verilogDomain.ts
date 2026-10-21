// ============================================================================
// 「哪些文件算编译域、哪些算沙盒域」——**宿主侧那一半**（Uri/文件索引）。
//
// R164：纯字符串的那一半（域界常量、extOf、四颗谓词、stripVerilogExt、watcherGlobs）
// 搬到 `shared/verilogDomain.ts` 并由这里 re-export——编译闭包引擎（`shared/compileClosure.ts`）
// 也要吃同一套判据，而引擎⛔ 能依赖 vscode（桌面壳的 webview 侧要用它）。
// ⇒ 域界仍只有一处能决定（片 C2 的初衷没变），只是那"一处"搬到了双壳都够得着的地方。
//
// 历史（为什么只许一处、`.sv`/`.vh` 曾在两块板隐身＝X8；`/\.sv?$/` 读反的两处实测后果）
// 逐字记在 `shared/verilogDomain.ts` 与下面各颗函数的注释里。
// ============================================================================
import * as vscode from 'vscode';
import * as path from 'path';
import { VERILOG_EXT, SANDBOX_EXT } from '../../shared/verilogDomain';

export * from '../../shared/verilogDomain';

/**
 * 逐扩展各扫一遍再并集。⛔ 把三颗合成一颗花括号写法的 glob：花括号方言在真宿主上本仓⛔ 验过
 * （桩吃两种形状，真宿主没跑过），而"少收一颗扩展"正是这次要修的病——宁可多两趟文件索引扫描
 * （只走文件树，⛔ 读正文；正文仍由调用方按需读）。
 */
async function findByExts(exts: string[]): Promise<vscode.Uri[]> {
  const seen = new Map<string, vscode.Uri>();
  for (const ext of exts) {
    const found = await vscode.workspace.findFiles(`**/*.${ext}`, '**/node_modules/**');
    for (const uri of found) if (!seen.has(uri.fsPath.toLowerCase())) seen.set(uri.fsPath.toLowerCase(), uri);
  }
  return [...seen.values()].sort((a, b) => a.fsPath.localeCompare(b.fsPath));
}

/**
 * Uri → 项目根相对名（'/' 分隔）。R153 深度自检新增：**根相对名只许有一份实现**。
 * 此前本仓写了七份，其中三份是"按根串长度切前缀"（`pathRel`／`examples.relOfRoot`／
 * `extension.ts` 的 `rel`）——
 * 盘符大小写一漂（`D:/p` ↔ `d:/p/lib/x.v`）就交出半截或整颗绝对路径；`path.relative`
 * 在 win32 上对盘符大小写不敏感（现读过），且根外的 Uri 会给出 `..` 开头 ⇒ 这里折回绝对路径
 * （与 `customEditors.relName` 同口径：工作区外的文档按绝对路径认，⛔ 混进相对名里）。
 */
export function rootRel(root: vscode.Uri, uri: vscode.Uri): string {
  const rel = path.relative(root.fsPath, uri.fsPath).replace(/\\/g, '/');
  return rel.startsWith('..') || path.isAbsolute(rel) ? uri.fsPath.replace(/\\/g, '/') : rel;
}

/** 编译域的全部源码文件（模块树/层次树/编译闭包扫描的唯一数据源） */
export function findVerilogUris(): Promise<vscode.Uri[]> { return findByExts(VERILOG_EXT); }

/** 沙盒域的电路文档（绑定候选、盘名裁尾等"整仓 .djs"扫描的唯一数据源） */
export function findSandboxUris(): Promise<vscode.Uri[]> { return findByExts(SANDBOX_EXT); }
