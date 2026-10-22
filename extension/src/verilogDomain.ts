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
import { isExcludedDirName, scanAcceptRel, sortRels, SCAN_DEPTH } from '../../shared/projectScan';

export * from '../../shared/verilogDomain';

const then = <T>(t: { then(onOk: (v: T) => void, onErr?: (e: unknown) => void): void }): Promise<T> =>
  new Promise<T>((res, rej) => t.then(res, (e) => rej(e)));

/** 盘点用哪颗根：调用方给的优先，否则第一颗工作区文件夹（片 3a 的"项目根＝工作区文件夹"口径）。
 *  ⚠ `findFiles` 会扫**全部**工作区文件夹，而桌面壳只有一棵 `project_dir` ⇒ 旧形状下第二颗根里的文件
 *  会以绝对名混进清单（`rootRel` 对根外 Uri 的裁量），两壳清单必然分岔。改成只看这一颗根。 */
function scanRoot(root?: vscode.Uri): vscode.Uri | undefined {
  return root ?? vscode.workspace.workspaceFolders?.[0]?.uri;
}

// 工程根的一次走树（R171＝任务 #86）：判据住 `shared/projectScan`（排除集/深度/字节序），这颗只做 IO，
// 与桌面壳 `scan_rels` 同一套规则、吃同一份 `shared/scanFixtures.json` 成对判。
// 交回的清单**不截帽**（帽在列表层，见 `shared/projectScan.capRels`）：模块树/编译闭包吃的就是这一串。
// 旧形状是 `workspace.findFiles('**/*.v','**/node_modules/**')`：排除集、深度、顺序都由 VS Code 决定
// （`dist/`、`target/`、点开头目录全进清单，且吃用户的 `files.exclude`）⇒ "两壳同一份清单"这句永远证不实。
export async function walkProjectRels(exts: readonly string[], root?: vscode.Uri): Promise<string[]> {
  const base = scanRoot(root);
  if (!base) return [];
  const out: string[] = [];
  const walk = async (dir: vscode.Uri, prefix: string, depth: number): Promise<void> => {
    if (depth > SCAN_DEPTH) return;
    let entries: [string, number][];
    try { entries = await then(vscode.workspace.fs.readDirectory(dir)); } catch { return; }
    for (const [name, ty] of entries) {
      const rel = prefix + name;
      if (ty === vscode.FileType.Directory) {
        if (!isExcludedDirName(name)) await walk(vscode.Uri.joinPath(dir, name), `${rel}/`, depth + 1);
      } else if (scanAcceptRel(rel, exts)) out.push(rel);
    }
  };
  await walk(base, '', 1);
  return sortRels(out);
}

/** 编译域的全部源码文件（模块树/层次树/编译闭包扫描的唯一数据源；**不截帽**＝>200 颗的工程⛔ 静默少一截） */
export async function findVerilogUris(root?: vscode.Uri): Promise<vscode.Uri[]> {
  return (await walkProjectRels(VERILOG_EXT, root)).map((rel) => vscode.Uri.joinPath(scanRoot(root)!, ...rel.split('/')));
}

/** 沙盒域的电路文档（绑定候选、盘名裁尾等"整仓 .djs"扫描的唯一数据源；同上，⛔ 截帽） */
export async function findSandboxUris(root?: vscode.Uri): Promise<vscode.Uri[]> {
  return (await walkProjectRels(SANDBOX_EXT, root)).map((rel) => vscode.Uri.joinPath(scanRoot(root)!, ...rel.split('/')));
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
