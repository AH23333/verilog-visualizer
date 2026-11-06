// ============================================================================
// 授权闸③（CONFIG_PROTOCOL §9.4 第三行）——调用方档案授权。
// ⚠ 折叠与判定的**主人住在 `shared/apiGrants.ts`**（R200 束2／#116 最后一半）：这颗文件只剩
//   "问 vscode 要原文＋存生效账"两件事。理由与 `.vv/api.json` 那颗一模一样：同一份工程目录里
//   用户写下的白名单，在 VS Code 里是真闸、在独立桌面上⛔ 有人读＝两壳安全档不同。（⚠ 这句自 R200 起**已过期**：桌面闸③**会问**这份档案——`protocol.rs::gate_rpc`・`mcpserver.rs::handle_line`；真欠的是把档案**念上屏**，那是 #126／#155 那一档。）
// ⚠ **读取时机**自 R240 起也改了口径：这颗文件⛔ 再把折结果 cache 到 activate 那一刻交出去，
//   判定方一律先 `await freshGrants(context)`（桌面同位置是 `gates::grants_effective`，从落地起就逐枪读盘）。
// 语义（只收窄、fail-closed、紧告警宽运行、subject 词表）全在那颗主人里，这里⛔ 复述第二套。
// ============================================================================
import * as vscode from 'vscode';
import { projectRoot } from './projectRootDomain';   // R434：这颗文件本来 import 的是 './dispatch'——dispatch⇄apiGrants 是颗静态环（与当年 dispatch⇄toolRegistry 同一族病，那颗已归 projectRootDomain）
import { loadApiContract } from './apiSurface';   // R181：白名单里的名字要对着**生效契约**查（这颗文件⛔ 认得工具账）
import { foldApiGrants, grantsUnreadable, grantsSummary, VVGrantsFold } from '../../shared/apiGrants';
import { isFileAbsent, readFailFact } from '../../shared/fsReadState';   // R434／#204：什么算"查无那份档案"＝一份主人

export interface GrantsSnapshot {
  /** `.vv/api.grants.json` 在盘上读到了（读到但解析失败也算在场） */
  present: boolean;
  /** 闸③真在跑＝解析成功且形状对 */
  active: boolean;
  /** 已绑档案的 subject → 白名单（未绑的调用方不在此表＝不受此闸约束） */
  bound: Record<string, string[]>;
  /** 上一次载入的告警（fail-closed 之类都在这） */
  notes: string[];
  /** 三态的第三态（R434／#204）：在场而读不动＝事实串，其余两态＝`null`（键名与桌面 `gates::grants_summary`
   *  同套；⛔ `undefined`——JSON 里它会整颗键消失，两壳键集差一颗＝rpcReplyFaces 成对尺当场红）。 */
  readError: string | null;
}

/** 上一次载入的结果留档：弹窗会消失、告警不能跟着消失——`sys.selfCheck` 靠它回答"这道闸现在到底在不在跑"。
 *  ⚠ 它只是**留档**（给纯同步的读数出口用），⛔ 是判定的输入：判定一律吃 `freshGrants` 那颗现读的折结果（R240）。 */
let fold: VVGrantsFold = { present: false, active: false, bound: {}, notes: [] };

export function grantsSnapshot(): GrantsSnapshot {
  return { present: fold.present, active: fold.active, bound: { ...fold.bound }, notes: fold.notes.slice(), readError: fold.readError ?? null };
}

/** `status` 那颗读数用的名册（键名与桌面 `gates::grants_summary` 逐字相同——§4 两壳同形）。 */
export function grantsRoster(): ReturnType<typeof grantsSummary> {
  return grantsSummary(fold);
}

function then<T>(t: { then(onOk: (v: T) => void, onErr?: (e: unknown) => void): void }): Promise<T> {
  return new Promise<T>((res, rej) => t.then(res, (e) => rej(e)));
}

/**
 * **每一枪现读**工程授权档案（R240／#116 余下半）：读盘 → 折 → 留档 → 把折结果交回判定方。
 * 为什么搬到每一枪（两条独立现读）：
 *  ① 桌面从 R200 落地那天起就是逐枪读盘（`gates::grants_effective` 在 `protocol.rs`・`mcpserver.rs` 的
 *    dispatch 头部），扩展壳把它 cache 在 activate ⇒ **同一份工程目录，改完白名单桌面下一枪就生效、
 *    VS Code 里照旧拿旧白名单拦人**＝两壳行为分岔（与这颗文件卷首讲的"两壳安全档不同"是同一族病，
 *    只是这次漂的一边是扩展壳自己）。
 *  ② 旧那句"请修好后再重启窗口"因此既⛔ 必要（改好即生效）、又是本仓卷首禁项（任何"请重启"算缺陷）。
 * 成本＝一发 `workspace.fs.readFile` 读一颗几百字节的配置，摊在工具执行前⛔ 可见；桌面同一位置读的是
 * 同一颗文件的同一次 `fs::read_to_string`。
 * 在册集取 `loadApiContract()`＝同一发闸链头上刚重折过的那份生效账（R242／#174 起契约也逐枪现读，
 *   `refreshApiContract` 刷在 `executeTool` 头上——白名单里"这颗名字契约认不认得"问的从此也是现在这一刻的账）。
 */
export async function freshGrants(context: vscode.ExtensionContext): Promise<VVGrantsFold> {
  const uri = vscode.Uri.joinPath(projectRoot(context), '.vv', 'api.grants.json');
  const ids = Object.keys(loadApiContract().tools);
  try {
    fold = foldApiGrants(ids, new TextDecoder().decode(await then(vscode.workspace.fs.readFile(uri))));
  } catch (e) {
    // 三态分得清（R434／#204，桌面镜像＝`gates::grants_effective`）：查无那份档案＝常返（阶段一常态）；
    // **在场而读不动**＝折成"这份档案读不出来、这一枪当作没有档案闸"，⛔ 再冒充"没那份档案"。
    if (isFileAbsent(e)) fold = foldApiGrants(ids, null);
    else fold = grantsUnreadable(ids, readFailFact(e, uri.path));
  }
  return fold;
}

/** 闸③的判定**⛔ 在这颗文件包第二层**（R240 摘掉了旧的 `checkGrant(subject, id)`）：那层壳把"拿的是哪份
 *  折结果"藏成模块级缓存，调用方⛔ 记得重读也⛔ 发现自己用的是过期档。判法只有一份主人＝
 *  `shared/apiGrants.ts::grantAllows`（桌面同位置叫 `gates::grant_allows`，`&Grants` 当实参传进 `gate_rpc`），
 *  扩展壳的调用方从此同样显式吃 `freshGrants` 的折结果：⛔ 不绑档案＝放行；绑了＝白名单内才放行；⛔ 放宽固有审批。 */
