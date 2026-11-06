/** #13 P3-c：自建工具清单页（USER_TOOLS §11 P3-c「设置面板清单页：名字/版本/来源/摘除钮」）。
 *  形态＝活动栏「代码编译」容器里的一颗树视图（与 codeFiles/modules 同族）：行＝`user.<name>@<version>`，
 *  副标＝来源（工程/会话）· sha256 前 12；摘除钮＝行内 contextValue 触发的 `verilogViz.uninstallUserTool`
 *  （走 executeTool(CALLER_UI)——审批卡与账全在闸门那边，本档零判断）。
 *  刷新＝userTools.ts 的 `setUserToolsChangeListener` 通知点（装/卸/回滚/启动装载各发一发）。 */
import * as vscode from 'vscode';
import { listUserTools, setUserToolsChangeListener } from './userTools';
import { t } from './i18n';

class UserToolItem extends vscode.TreeItem {
  constructor(readonly toolName: string, title: string, version: string, source: 'session' | 'project', sha256: string) {
    super(`${toolName}@${version}`);
    this.tooltip = `${title}（${toolName}）`;
    this.description = `${source === 'project' ? t('工程') : t('会话')} · ${sha256.slice(0, 12)}`;
    this.contextValue = 'vvUserTool';   // 摘除钮的 when 子句锚（package.json menus.view/item/context）
  }
}

export class UserToolsTree implements vscode.TreeDataProvider<UserToolItem> {
  private readonly emitter = new vscode.EventEmitter<undefined>();
  readonly onDidChangeTreeData = this.emitter.event;
  constructor() { setUserToolsChangeListener(() => this.emitter.fire(undefined)); }
  /** 手动刷新（refreshAllTrees 的标题钮也走这——与通知点同一颗发射器）。 */
  refresh(): void { this.emitter.fire(undefined); }
  getTreeItem(e: UserToolItem): vscode.TreeItem { return e; }
  getChildren(): UserToolItem[] {
    return listUserTools().map((r) => new UserToolItem(r.name, r.title, r.version, r.source, r.scriptSha256));
  }
}
