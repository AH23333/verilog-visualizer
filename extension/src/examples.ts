// 示例与新建文件（片 5-A6）：ExamplesDialog/新建模板菜单随旧 UI 退役，
// 落成两颗命令——QuickPick 选示例写入工作区 examples/，输入框建 .v 模板。
import * as vscode from 'vscode';import { writeWithSnapshotFs } from './snapshots';

import { projectRoot } from './dispatch';
import { ensureDirMeta, workspaceWriteTrusted } from './sandboxFiles';
import { uniqueName, sanitizeNameInput } from './naming';
import { rootRel } from './verilogDomain';
import { executeTool, CALLER_UI, ToolError, toolFailToast } from './toolRegistry';
import { t } from './i18n';   // R524（21 号档 W15）：UI 字面量过 t()（i18n 反向 lint 的面上违例）
import { VERILOG_EXAMPLES } from '../../shared/examples';
import { integrityDirHit } from '../../shared/projectScan';

/** 跳目录闸的 rel 形（fs 写族六臂共用一颗，桌面 `refuse_excluded_dirs(with_tail=true)` 镜像）：
 *  R474／用户令「资源管理器不屏蔽文件」——写面闸从扫描排除尺收窄为**完整性集**（只 .git/.vv）：
 *  旧形借扫描尺当写闸＝node_modules/dist/点开头全被拒，.github/ci.yml 连编辑器都打不开（真机复现在案）。
 *  工程根本身另立闸（桌面 `refuse_project_root_target` 同臂——删/改根＝整个工程）。
 *  R515（17 号档 M1·扩展臂）：`withTail=false`＝尾段是文件名不查（桌面 create_file_at／save_export_at
 *  文件面同参）——建/改/移/删/拷那族保持缺省 true（尾段也可能是目录）。 */
export function refuseExcludedDirsRel(rel: string, toolId: string, verb: string, withTail = true): void {
  const norm = rel.replace(/\\/g, '/');
  if (norm === '' || norm === '.' || norm === './') throw new ToolError('BAD_REQUEST',
    `[API_BAD_REQUEST] ${toolId}：工程根本身⛔ ${verb}（那是整个工程）`, '',
    '对具体文件或子目录动手');
  const bad = integrityDirHit(norm, withTail);
  if (bad) throw new ToolError('BAD_REQUEST',
    `[API_BAD_REQUEST] ${toolId} 没${verb}：「${bad}/」是完整性目录（仓库内部与审计账⛔ 归本工具改写）`, '',
    '工程源码树内动手（node_modules/dist/.vscode 等自 R474 起开放；.git/.vv 归仓库与回退网）');
}

/** create 族入口：dirUri 折 rel（工程外＝无此闸，桌面 !dir_outside 同臂）后交 `refuseExcludedDirsRel`。
 *  createFile 传**补完后缀**的名（尾段带 .v/.djs ⫦ 排除名＝照建，桌面同臂）。 */
function assertNotExcludedDirs(dirUri: vscode.Uri, context: vscode.ExtensionContext, name: string, toolId: string): void {
  const rel = rootRel(projectRoot(context), dirUri);
  if (rel.startsWith('..') || rel.startsWith('/') || /^[a-zA-Z]:/.test(rel)) return;   // 工程外＝无此闸
  refuseExcludedDirsRel(rel ? `${rel}/${name}` : name, toolId, '建');
}

const then = <T>(t: { then(onOk: (v: T) => void, onErr?: (e: unknown) => void): void }): Promise<T> =>
  new Promise<T>((res, rej) => t.then(res, (e) => rej(e)));

/** root 相对posix路径（目录表定位用） */
// 根相对名转交一颗主人（这颗原是"截前缀"的一份：盘符大小写一漂就交半截路径）
function relOfRoot(root: vscode.Uri, uri: vscode.Uri): string { return rootRel(root, uri); }

/** QuickPick 选示例 → 写入 examples/<名> → 开文本编辑器 → 自动编译出电路 */
export async function openExamples(context: vscode.ExtensionContext, compileAndShow: (uri: vscode.Uri) => Promise<void>): Promise<void> {
  // R524（21 号档 W14）：Workspace Trust 前置拦——openExamples 直写工作区（createDirectory＋落盘），
  //   修前完全没过信任闸：受限模式里照样能写盘。同族三颗新建命令都有闸，独这颗漏。
  if (!workspaceWriteTrusted(t('打开示例电路'))) return;
  const picked = await vscode.window.showQuickPick(
    VERILOG_EXAMPLES.map((e) => ({ label: e.title, description: e.fileName, detail: e.description, example: e })),
    { placeHolder: t('选择示例电路（写入工作区 examples/ 并打开）') },
  );
  if (!picked) return;
  const root = projectRoot(context);
  const dir = vscode.Uri.joinPath(root, 'examples');
  await then(vscode.workspace.fs.createDirectory(dir));
  const name = await uniqueName(dir, picked.example.fileName);
  const uri = vscode.Uri.joinPath(dir, ...name.split('/'));
  await writeWithSnapshotFs(uri, new TextEncoder().encode(picked.example.source));   // R280／#179
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri));
  await compileAndShow(uri);
}

/** fs.createFile(kind=sandbox) 的 headless 机械体：消毒+ (n) 去重+空画布落盘+「目录有部件就有表」。返回终 uri。 */
export async function createSandboxFile(context: vscode.ExtensionContext, dirUri: vscode.Uri, rawName: string): Promise<vscode.Uri> {
  const cleaned = sanitizeNameInput(rawName);
  // ⚠ R177：这颗⛔ 裸抛。执行器把裸抛折成 `[API_HANDLER_ERROR]`＋hint"这颗工具内部炸了（不是你的实参问题）……
  //   反复重现＝报人类的工具缺陷"（toolRegistry.ts:192-195），而真因是调用方给的名字消毒后为空——
  //   那句话会把 agent 推向"查工具内部/原样重试"这两件错事。同族 R168 已把 fs.rename／fs.move 改成 BAD_REQUEST，这三颗是漏的那一头。
  if (!cleaned) throw new ToolError('BAD_REQUEST', '[API_BAD_REQUEST] fs.createFile(kind=sandbox) 没执行：电路名消毒后为空（只剩空格、标点或 `../`）', '',
    '换一个含有效段的名字（后缀⛔ 用带，本工具自动补 `.djs`；(n) 去重由它负责）');
  const name = /\.djs$/i.test(cleaned) ? cleaned : `${cleaned}.djs`;
  assertNotExcludedDirs(dirUri, context, name, 'fs.createFile');   // 跳目录闸在落笔前面（同族纪律）
  const root = projectRoot(context);
  const finalName = await uniqueName(dirUri, name);       // (n) 去重对**目标目录**判定
  const uri = vscode.Uri.joinPath(dirUri, ...finalName.split('/'));
  await writeWithSnapshotFs(uri, new TextEncoder().encode('{"cells":[]}'));   // R280／#179
  await ensureDirMeta(context, relOfRoot(root, vscode.Uri.joinPath(uri, '..')));   // 新电路即部件 ⇒「目录有部件就有表」
  return uri;
}

/** fs.createFile(kind=verilog) 的 headless 机械体：消毒+ (n) 去重+子目录创建+最小模板。返回终 uri。 */
export async function createVerilogFile(context: vscode.ExtensionContext, dirUri: vscode.Uri, rawName: string): Promise<vscode.Uri> {
  const cleaned = sanitizeNameInput(rawName);
  if (!cleaned) throw new ToolError('BAD_REQUEST', '[API_BAD_REQUEST] fs.createFile(kind=verilog) 没执行：文件名消毒后为空（只剩空格、标点或 `../`）', '',
    '换一个含有效段的名字（后缀⛔ 用带，本工具自动补 `.v`；子目录会一并 createDirectory）');
  const name = /\.v$/i.test(cleaned) ? cleaned : `${cleaned}.v`;
  assertNotExcludedDirs(dirUri, context, name, 'fs.createFile');   // 跳目录闸在子目录创建与落笔前面（桌面同臂顺序）
  const stem = name.replace(/\.v$/i, '').replace(/[\\/:*?"<>|]/g, '_');
  if (name.includes('/')) {
    await then(vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(dirUri, ...name.slice(0, name.lastIndexOf('/')).split('/'))));
  }
  const finalName = await uniqueName(dirUri, name);
  const uri = vscode.Uri.joinPath(dirUri, ...finalName.split('/'));
  const template = `module ${stem.replace(/^.*\//, '')} (\n    // input  a,\n    // output y\n);\n\nendmodule\n`;
  await writeWithSnapshotFs(uri, new TextEncoder().encode(template));   // R280／#179
  return uri;
}

/** fs.createFolder 的 headless 机械体：消毒（可含子路径）+递归建目录。返回终目录 uri。 */
export async function createFolder(context: vscode.ExtensionContext, dirUri: vscode.Uri, rawName: string): Promise<vscode.Uri> {
  const parts = String(rawName ?? '').replace(/\\/g, '/').split('/').map((p) => p.trim())
    .filter((p) => p && p !== '.' && p !== '..')        // ⛔ 目录逃逸；段内非法字符消毒（与 dispatch 同款口径）
    .map((p) => p.replace(/[*?"<>|:]/g, '_'));
  if (!parts.length) throw new ToolError('BAD_REQUEST', '[API_BAD_REQUEST] fs.createFolder 没执行：文件夹名消毒后为空（每段都是空格、点或非法字符）', '',
    '给至少一段有效名字（多段用 / 分隔；`..` 段会被丢掉＝⛔ 借目录名逃出工程根）');
  assertNotExcludedDirs(dirUri, context, parts.join('/'), 'fs.createFolder');   // 跳目录闸在落笔前面（with_tail＝建的就是目录）
  const uri = vscode.Uri.joinPath(dirUri, ...parts);
  await then(vscode.workspace.fs.createDirectory(uri));
  return uri;
}

/** 新建沙盒电路（.djs）：输入框拿名字（自动补后缀）→ **fs.createFile 工具**落盘 → 直接进画布。
 *  dirUri（R144 目录右键「在此新建」）＝落进该目录；不给＝项目根。 */
export async function newSandboxFile(context: vscode.ExtensionContext, openDoc: (uri: vscode.Uri) => void, dirUri?: vscode.Uri): Promise<vscode.Uri | undefined> {
  // Workspace Trust（2026-11-08）：工具层闸虽在（executeTool 的 .catch 会把拒句吞成静默）——
  // 前置拦＝给用户实话，⛔ 弹完输入框再悄悄没下文。
  if (!workspaceWriteTrusted(t('新建沙盒电路'))) return undefined;
  const raw = await vscode.window.showInputBox({
    prompt: t('新沙盒电路名（自动补 .djs 后缀）'),
    value: t('电路.djs'),
    placeHolder: 'adder.djs',
  });
  if (!raw) return undefined;                           // 取消＝正常下落（⛔ 报错）
  // R524（21 号档 W15）：拒单/炸单上脸——消毒后为空这族 BAD_REQUEST 旧形被吞成"点完没反应"。
  const r = await executeTool(context, CALLER_UI, 'fs.createFile', { dir: (dirUri ?? projectRoot(context)).fsPath, name: raw, kind: 'sandbox' })
    .catch((e) => { toolFailToast(t('新建沙盒电路'), e); return undefined; }) as { uri: string } | undefined;
  if (!r) return undefined;
  const uri = vscode.Uri.file(r.uri);
  openDoc(uri);                                          // 沙盒的一切编辑都在画布里：建完就开
  return uri;
}

/** 新建沙盒文件夹：输入框拿名字（可含子路径）→ **fs.createFolder 工具**递归建目录。dirUri＝建在它下面。 */
export async function newSandboxFolder(context: vscode.ExtensionContext, dirUri?: vscode.Uri): Promise<vscode.Uri | undefined> {
  if (!workspaceWriteTrusted(t('新建文件夹'))) return undefined;   // Workspace Trust：前置拦（同上）
  const raw = await vscode.window.showInputBox({
    prompt: t('新文件夹名（可含子路径）'),
    value: t('新文件夹'),
    placeHolder: 'parts/gates',
  });
  if (!raw) return undefined;
  // R524（21 号档 W15）：拒单/炸单上脸（同 newSandboxFile 那条）。
  const r = await executeTool(context, CALLER_UI, 'fs.createFolder', { dir: (dirUri ?? projectRoot(context)).fsPath, name: raw })
    .catch((e) => { toolFailToast(t('新建文件夹'), e); return undefined; }) as { uri: string } | undefined;
  return r ? vscode.Uri.file(r.uri) : undefined;
}

/** 新建 .v：输入框拿名字（自动补后缀）→ **fs.createFile 工具**落模板 → 打开编辑器。dirUri＝落进该目录（R144 目录右键）。 */
export async function newVerilogFile(context: vscode.ExtensionContext, dirUri?: vscode.Uri): Promise<vscode.Uri | undefined> {
  if (!workspaceWriteTrusted(t('新建 Verilog 文件'))) return undefined;   // Workspace Trust：前置拦（同上）
  const raw = await vscode.window.showInputBox({
    prompt: t('新 Verilog 文件名（自动补 .v 后缀）'),
    value: 'top.v',
    placeHolder: 'top.v',
  });
  if (!raw) return undefined;                           // 取消＝正常下落（⛔ 报错）
  // R524（21 号档 W15）：拒单/炸单上脸（同 newSandboxFile 那条）。
  const r = await executeTool(context, CALLER_UI, 'fs.createFile', { dir: (dirUri ?? projectRoot(context)).fsPath, name: raw, kind: 'verilog' })
    .catch((e) => { toolFailToast(t('新建 Verilog 文件'), e); return undefined; }) as { uri: string } | undefined;
  if (!r) return undefined;
  const uri = vscode.Uri.file(r.uri);
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri));
  return uri;
}
