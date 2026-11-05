// ============================================================================
// 「工程根到底在哪」——宿主侧那一颗主人（R434 从 `dispatch.ts` 搬出）。
//
// 为什么要有这颗档：`projectRoot` 的正本一直住在 `dispatch.ts`，而 `dispatch` 静态 import 了
// `toolRegistry`（那颗执行器）。执行器想给审计的成功那行补"受力路径"那句（`targetNoteOf` 要拿根把
// 回包里的绝对路径折回工程内相对形），就必须吃这颗根——反着静态 import 回去＝成环，这条规矩就写在
// `dispatch.ts` 给 `apiAudit` 走动态 import 那句注释里。搬进一颗谁都够得着的档＝`dispatch` 原样
// re-export（十二处既有调用点一字不动），执行器从此吃的也是**同一颗**根，⛔ 第三份"打开的那个文件夹"写法。
// ============================================================================
import * as vscode from 'vscode';

/**
 * 工程配置的家：⚠ **一直**是 `globalStorageUri/project_files`，跟着工作区走的是源文件（见 `projectRoot`）。
 * 分成两颗是有理由的：把 `project_config.json` 扔进用户打开的那个文件夹＝在他的仓库里造一颗
 * 没人要求的文件。片 5 起配置整体换成 `contributes.configuration`，这颗目录只剩旧档迁移（片B）还读。
 */
export function configRoot(context: vscode.ExtensionContext): vscode.Uri {
  return vscode.Uri.joinPath(context.globalStorageUri, 'project_files');
}

/**
 * 项目根＝**打开的那个文件夹**（R139 片 3 换轨）。
 * 没打开任何文件夹时退回旧家（`globalStorageUri/project_files`）。
 * 多根工作区只认第一颗（在册取舍）；扫描跳过 `node_modules` 与点开头目录（`ProjectStore.SKIP_DIRS`）。
 */
export function projectRoot(context: vscode.ExtensionContext): vscode.Uri {
  const folder = vscode.workspace.workspaceFolders?.[0];
  return folder ? folder.uri : configRoot(context);
}
