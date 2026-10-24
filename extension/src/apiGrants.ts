// ============================================================================
// 授权闸③（CONFIG_PROTOCOL §9.4 第三行）——调用方档案授权。
// ⚠ 折叠与判定的**主人住在 `shared/apiGrants.ts`**（R200 束2／#116 最后一半）：这颗文件只剩
//   "问 vscode 要原文＋存生效账"两件事。理由与 `.vv/api.json` 那颗一模一样：同一份工程目录里
//   用户写下的白名单，在 VS Code 里是真闸、在独立桌面上⛔ 有人读＝两壳安全档不同。（⚠ 这句自 R200 起**已过期**：桌面闸③**会问**这份档案——`protocol.rs:1273`・`mcpserver.rs:459`；真欠的是把档案**念上屏**，那是 #126／#155 那一档。）
// 语义（只收窄、fail-closed、紧告警宽运行、subject 词表）全在那颗主人里，这里⛔ 复述第二套。
// ============================================================================
import * as vscode from 'vscode';
import { projectRoot } from './dispatch';
import { loadApiContract } from './apiSurface';   // R181：白名单里的名字要对着**生效契约**查（这颗文件⛔ 认得工具账）
import { foldApiGrants, grantAllows, grantsSummary, VVGrantsFold } from '../../shared/apiGrants';

export interface GrantsSnapshot {
  /** `.vv/api.grants.json` 在盘上读到了（读到但解析失败也算在场） */
  present: boolean;
  /** 闸③真在跑＝解析成功且形状对 */
  active: boolean;
  /** 已绑档案的 subject → 白名单（未绑的调用方不在此表＝不受此闸约束） */
  bound: Record<string, string[]>;
  /** 上一次载入的告警（fail-closed 之类都在这） */
  notes: string[];
}

/** 上一次载入的结果留档：弹窗会消失、告警不能跟着消失——`sys.selfCheck` 靠它回答"这道闸现在到底在不在跑"。 */
let fold: VVGrantsFold = { present: false, active: false, bound: {}, notes: [] };

export function grantsSnapshot(): GrantsSnapshot {
  return { present: fold.present, active: fold.active, bound: { ...fold.bound }, notes: fold.notes.slice() };
}

/** `status` 那颗读数用的名册（键名与桌面 `gates::grants_summary` 逐字相同——§4 两壳同形）。 */
export function grantsRoster(): ReturnType<typeof grantsSummary> {
  return grantsSummary(fold);
}

function then<T>(t: { then(onOk: (v: T) => void, onErr?: (e: unknown) => void): void }): Promise<T> {
  return new Promise<T>((res, rej) => t.then(res, (e) => rej(e)));
}

/**
 * 读工程授权档案（activate 一次性加载；热更新需重启窗口——与 .vv/api.json 覆盖同一姿态）。
 * 返回告警 notes（合法且没野名时为空数组）。
 */
export async function loadProjectGrants(context: vscode.ExtensionContext): Promise<string[]> {
  fold = { present: false, active: false, bound: {}, notes: [] };
  let raw: string | null = null;
  try {
    raw = new TextDecoder().decode(await then(vscode.workspace.fs.readFile(vscode.Uri.joinPath(projectRoot(context), '.vv', 'api.grants.json'))));
  } catch {
    raw = null;                                   // 缺席＝常返（阶段一常态）
  }
  fold = foldApiGrants(Object.keys(loadApiContract().tools), raw);
  return fold.notes.slice();
}

/** 闸③唯一判定入口：subject 未绑档案＝true（不受此闸）；绑了＝白名单内才放行。⛔ 不放宽固有审批。 */
export function checkGrant(subject: string, toolId: string): boolean {
  return grantAllows(fold, subject, toolId);
}
