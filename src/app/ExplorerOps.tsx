/**
 * R369／#202：explorer 文件操作组装器——侧栏层级树「explorer 右键那一半能力」的正主修复。
 * 右键菜单（新建/重命名/删除/复制路径）接 R368 宿主刚落的四颗 RPC（desktop.ts::
 * bridgeCreateFile／bridgeCreateFolder／bridgeRenamePath／bridgeDeletePath——⛔ 本文件只消费，
 * 桥面与 Rust 臂不归这刀管；调用点纪律＝desktop.ts 是前端唯一桥面，本文件是这四颗的唯一 UI 消费点）。
 * 分工：IdeShell 持树与触发信封（行右键坐标/节头动作钮），这里组装菜单与对话框、发枪、亮错误脸；
 * 宿主拒单（BAD_REQUEST/NOT_FOUND/TOO_LARGE…带 why 原文）＝节尾 transient 错误行 6s 自退
 * （DocApp flashNote 同形）；成功不需要横幅——树的刷新本身就是反馈（VS Code 同款下落）。
 * 复用（⛔ 重造）：对话框＝QuickInput 服务层 src/app/quickInput（showInput/showConfirm——vscode
 * 风格键鼠两全，重命名的主干预选、R241 的 data-vv-ok/cancel 稳定锚都白得；批次B 从
 * src/components 的 PromptDialog/ConfirmDialog 上收，两段式删除语义走 showConfirm 句柄的 update）；
 * 菜单＝ContextMenu（fixed 定位吃
 * viewport 坐标，.ide-sidebar 没有 contain/transform ⇒ 不构成 fixed 包含块——侧栏里定位正确，
 * 本刀实读核实）。
 * R370／#202：重命名成功多一路回调 onSourceRenamed → IdeShell（已开的源码格/画布格随迁 retarget
 * ——收 H 刀「改名后已开格留死路径」的已知局限；本文件只递枪，retarget 与格内脏标记都在 IdeShell 那头）。
 * R387／#202：三栏扩形（kind 'u'＝统一树「资源管理器」）——
 *  - 行菜单升满（VS Code explorer 对表）：新建文件/新建文件夹（落点＝目录行本身/文件行的父目录）＋
 *    重命名（多选⛔——单选才可用，VS Code 同款）＋删除（**多选整集**一颗确认框）＋复制路径（多路径
 *    换行拼，VS Code 同款）＋复制/剪切/**粘贴**＋ .djs 专属「设为部件/取消部件」（bridgeSetDocRole）；
 *  - 空白/节头菜单（nodeId=null）：新建文件/新建文件夹/粘贴/刷新（刷新＝onChanged([''])全清重取根）；
 *  - **剪贴板**＝模块级单例（copy/cut＋根相对路径集）：三节各挂一颗本组件，实例 state 互不可见＝
 *    跨节复制粘贴断粮；模块级＝同一窗口三节一颗剪贴板（任务口径「窗口内一致即可」）。⛔ 进宿主：
 *    VS Code 的跨窗系统剪贴板＝后续刀（OS 剪贴板只装文本，装不了「剪切」态）。读取时机＝开菜单
 *    那一刻（menuItems 渲染期读）——快照语义与 VS Code 相同。
 *  - **粘贴语义**（照 VS Code）：目标目录先 childrenOf 直读同层实名（让位命名要对表现场）；
 *    cut＝逐颗 renamePath（**原名让位⛔**——移动保持原名，撞名＝宿主拒单进错误脸收集）；
 *    copy＝逐颗 copyPath（撞名→「name 副本」→「name 副本 (n)」自动让位——VS Code incrementFileName
 *    的本地化 copy 后缀语义＋仓内 C4 ` (n)` 去重先例〔sandboxStore.getUniqueName〕）；
 *    多文件**逐颗走**，失败收集进错误脸（⛔ 一颗失败全停）；cut 粘贴成后清剪贴板（VS Code 同款）。
 *  - 删除＝多选一颗确认框（标题「永久删除选中的 {n} 项？」）；统一树的目录颗数＝childrenOf
 *    **直读清单**（直接子层——递归数⛔ node_modules 会炸；帽咬着＝「至少」口径；读不出＝诚实说数不清）。
 * W3／R407（步④）：绑定表菜单脸——可绑域行（isBindablePath 同域：.djs／.v/.sv/.vh）长「固化
 *  自动绑定」（bridgeMaterializeBindings——bindings.materialize 的桌面脸）：把「未录入且同名自动
 *  命中」的解析固化进文档目录表（已记录⛔ 动——宿主语义）。结果（固化清单或「没有需要固化的」）
 *  进节尾 transient 注行（.ide-op-note・中性・6s 自退・DocApp flashNote 同形）；有固化 ⇒ 失效文档
 *  目录（目录表落那层）。域界问 shared/verilogDomain 的 isBindablePath（R388 主人，⛔ 二写）。
 * R452／#221（W4）：三节全统一树后的死分支清账（低③）——R369 两节菜单（menuItems/countUnder）
 *  与 `kind === 'u' ?` 的 src/doc 死路整删（kind 窄化 'u'），rels/truncated props 随全量清单口径
 *  死路一并退役。新增 section prop（'src'/'doc'——UnifiedTree 按 sectionId 下钻，缺席＝资源
 *  管理器节）：新建缺省名按节分流（中③ newFileDefaultName：src 节 new_file.v 过 isVerilogPath
 *  域界——.txt 会被该节过滤器滤走＝建完看不见）；doc 节「新建文件」分流「新建文档」（低④
 *  bridgeNewDoc——createFile ⛔ .djs 的 R369 分工照旧；恒落工程根的旧局限已由 R666g（F2）接真：
 *  dir 折进 name，两壳 sanitize 保段）。
 * R666g／#232：ExplorerOps 簇四罪收口——**F1** 换根清剪贴板（板账拆居 explorerClipboard.ts，
 *  `resetExplorerClipboard` 进 IdeShell applyRootSwap：模块级板是根相对的账，旧形换根后粘贴打
 *  新工程同名 rel＝跨工程搬真档）；
 *  **F2** new-doc 落点随 dir（上文）；**F3** 行键盘接真（F2/Delete/Mod+C·X·V 走 direct 通道回
 *  同一批函数，主人在 UnifiedTree）；**F4** 快照死账接活（空白/行右键「从快照恢复…」＝现成
 *  listSnapshots/restoreSnapshot 两腿的首颗消费者，删除确认措辞同步换正话）。
 */
import { useEffect, useState } from 'react';
import { useTransientNote } from '../hooks/useTransientNote';
import { recordNoticeHistory } from './noticeService';   // B83：错误句同步历史面（包 flash 一处）
import { t } from '../i18n';
import ContextMenu, { type ContextMenuItem } from '../components/ContextMenu';
import { showInput, showPick, showConfirm, type ConfirmBoxOptions } from './quickInput/quickInputService';
import { bridgeChildrenOf, bridgeCopyPath, bridgeCreateFile, bridgeCreateFolder, bridgeNewDoc, bridgeRenamePath, bridgeDeletePath, bridgeSetDocRole, bridgeMaterializeBindings, bridgeRevealPath } from '../lib/host/desktop';
import { getHost, type SnapshotList } from '../lib/host/host';
import { isBindablePath } from '../../shared/verilogDomain';
import { parentDir } from '../lib/vpath';
import { relOfUnifiedId, isDescendantTarget } from './explorerTree';
import { explorerClipboard } from './explorerClipboard';   // R666g（F1）：板账本体住独立档（清板家归账本，⛔ 挂组装器——⑨a 薄壳纪律在册）
// R456／报障⑦：右键绑定组对齐扩展壳 explorer/context（5 项，见文件头注与 bindingMenu.ts）。
import { requestIdeOpen } from './ideBus';
import { errorText } from './errorText';
import IdeError from './IdeError';
import {
  openBindingPicker, auditBindings, completeBindings, openBindingConfig, type BindingActionDeps,
} from './bindingMenu';

/** 宿主拒单原文上屏（裁长度——侧栏⛔ 把布局撑破；IdeShell 的 why 同款 160）。 */

/** 绝对路径拼接（复制路径用）：工程根本就带 Windows 反斜杠，rel 是宿主交的 `/` 形——统一折成 `\`。
 *  （桌面壳正本＝Windows；真有非 Windows 桌面版那天再按壳分流。） */
export const absPath = (root: string, rel: string) => root.replace(/[\\/]+$/, '') + '\\' + rel.split('/').join('\\');

/** rel → 父目录（''＝根；'a/b.v' → 'a'）。统一树失效链的目录提示用。
 *  主人＝src/lib/vpath.ts::parentDir（r90 单主闸：本文件⛔ 再手写形状，只许转发）。 */
export const parentDirOf = parentDir;

/** 写剪贴板：async Clipboard 先行；被拒/缺席（非安全上下文）＝execCommand 老路兜底；
 *  两路全败＝抛（调用方错误脸接——⛔ 静默装成功）。
 *  B5a 起 export：tab 右键「复制路径/复制相对路径」同一颗（⛔ 第二份剪贴板写法）。 */
export async function copyText(s: string): Promise<void> {
  try { await navigator.clipboard.writeText(s); return; } catch { /* 落 execCommand 兜底 */ }
  const ta = document.createElement('textarea');
  ta.value = s;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  const ok = (() => { try { return document.execCommand('copy'); } catch { return false; } })();
  ta.remove();
  if (!ok) throw new Error('execCommand("copy") 被拒');
}

/** 节点 id → 末段名（重命名预填＋确认框标题）。叶子 `src:sub/top.v`→`top.v`、`u:sub/top.v`→`top.v`
 *  （前缀＝首个 `:` 之前——src:/doc:/u: 三族同式）；文件夹 `dir:src:sub/deep`→`deep`
 *  （第二个 `:` 之后才是路径——kind 段自己也带一个冒号）。 */
export const nameOfId = (id: string) => {
  const path = id.startsWith('dir:') ? id.slice(id.indexOf(':', 4) + 1) : id.slice(id.indexOf(':') + 1);
  return path.split('/').pop() || path;
};

/** 路径 → 末段名（删除确认框标题用——那边手里是根相对路径不是树 id）。 */
export const nameOfPath = (rel: string) => rel.split('/').pop() || rel;

/** `dir:<kind>:<dirpath>` → dirpath（右键菜单的落点目录）。R387 起 kind 含 'u'（统一树）。 */
export const dirOfId = (id: string, kind: 'src' | 'doc' | 'u') => id.slice(kind.length + 5);

/** R452／#221（中③）：新建文件的缺省名——src 节＝new_file.v（过 isVerilogPath 域界；.txt 会被
 *  该节的文件过滤器滤走＝建完看不见的病）；其余节（资源管理器）＝new_file.txt 照旧（任意扩展名
 *  已放开——白名单让位给宿主拒单）。 */
export const newFileDefaultName = (section?: 'src' | 'doc'): string => (section === 'src' ? 'new_file.v' : 'new_file.txt');

/**
 * R387：explorer 剪贴板（板账本体已拆居 explorerClipboard.ts——R666g F1；why 见该档头注）。
 * 「粘贴」项的可用态以开菜单那一刻的快照为准（VS Code 同款），开菜单即重渲染＝读数必新鲜。
 */
const clipRef = explorerClipboard;

/** R666g（F4）：最近删掉的那一颗（「从快照恢复…」的预填——删完想拿回，不用手敲路径）。 */
let lastDeletedRel = '';

/**
 * R387：复制粘贴的让位命名（照 VS Code）：不撞名＝原名；撞名→「name 副本.ext」；再撞→
 * 「name 副本 (1).ext」起号（仓内 C4 ` (n)` 去重先例＝sandboxStore.getUniqueName 的同式循环）。
 * 扩展名保原样（lastIndexOf '.'，dot>0 才算文件——`.djs` 这类点首名按目录式整名加后缀）。
 */
export function conflictFreeCopyName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf('.');
  const isFile = dot > 0;
  const base = isFile ? name.slice(0, dot) : name;
  const ext = isFile ? name.slice(dot) : '';
  const first = `${base} ${t('副本')}${ext}`;
  if (!taken.has(first)) return first;
  let n = 1;
  while (taken.has(`${base} ${t('副本')} (${n})${ext}`)) n++;
  return `${base} ${t('副本')} (${n})${ext}`;
}

/** 触发信封：UnifiedTree 持有（三节全统一树——树行右键/节头动作钮/空白右键往这里递一枪），
 *  本组件接住后组装菜单/对话框。R452／#221（低③）：kind 窄化 'u'——src/doc 两节的直持信封
 *  随 R369 两节菜单死分支一并退役（每棵树 opReq 本地，跨节 req 不存在）。 */
export interface ExplorerOpRequest {
  /** 哪一节（统一树「资源管理器」——R452 起 'u' 是唯一值：三节各挂一颗本组件，非本节的枪此处不接）。 */
  kind: 'u';
  /** 树行 id；null＝节根/空白（统一树的空白菜单）。id 契约见 explorerTree.ts：
   *  `src:<rel>`／`doc:<rel>`／`dir:<kind>:<dirpath>`／（'u' 节另有两个族）`u:<rel>`、`note:<dir>`。 */
  nodeId: string | null;
  /** direct＝跳过菜单直发那一族动作（节头动作钮＝新建两颗；R666g F3 起行键盘也走这通道——
   *  F2＝rename、Delete＝delete、Mod+C/X/V＝copy/cut/paste；VS Code 的 pane actions 行为同族）。
   *  缺席＝右键弹菜单。 */
  direct?: 'new-file' | 'new-folder' | 'rename' | 'delete' | 'copy' | 'cut' | 'paste';
  /** 右键的 viewport 坐标（ContextMenu 是 fixed 定位）。 */
  x?: number;
  y?: number;
  /** R387：统一树的多选集快照（右键那一刻 tree.selectedIds——多文件删除/复制/剪切/拖拽的射程）。
   *  src/doc 两节单选，缺席＝[nodeId]。 */
  selection?: string[];
}

/** 四族操作的请求描述符（批次B：⛔ React state——形态即 commit/deleteMessage 的入参形状，
 *  弹框归 QuickInput 服务层；同一时刻至多一张的互斥语义由服务层队列天然保证）。 */
type DialogState =
  | { mode: 'new-file' | 'new-doc' | 'new-folder'; dir: string | null }  // dir＝落点目录（null＝节根/工程根）
  | { mode: 'rename'; from: string; name: string }                       // from＝根相对现路径；name＝现名（末段，输入框预选主干用）
  | { mode: 'delete'; targets: string[]; isDir: boolean; count: number; cap: boolean; dirRels?: string[] }; // R387：targets＝多选整集；count<0＝直读清单没读出（诚实「数不清」）；cap＝直读帽咬着（「至少」口径）。hunt-M4：dirRels＝多选里哪些 target 是目录（isDir 在多选恒 false〔L244〕——台账摘除按颗判的凭据，⛔ 全丢）

interface ExplorerOpsProps {
  /** 哪一节（统一树「资源管理器」——R452 起 'u' 是唯一值）。R452／低③ 清账后组件本体不再读它
   *  （`kind === 'u' ?` 死路全删）——值由挂载面字面（UnifiedTree 的 `<ExplorerOps kind="u"`）与
   *  信封（req.kind）各自携带；prop 保留＝挂载处的节身份自述（三节各挂一颗，测试锚按它认树）。 */
  kind: 'u';
  /** 触发信封（右键/节头钮/空白右键）。 */
  req: ExplorerOpRequest | null;
  /** 枪已接住（宿主清触发态——同一枪⛔ 接两次）。 */
  onRequestDone: () => void;
  /** 操作成功后的刷新主人：UnifiedTree 的缓存失效链（按目录提示增量——⛔ 全量重拉 node_modules）。
   *  R387 起带目录提示（失效哪几层）。 */
  onChanged: (dirs?: string[]) => void;
  /** 工程根（status 桥读数——复制路径拼绝对路径用；缺席＝错误脸说真话）。 */
  projectRoot: string | null;
  /** R452／#221（中③/低④）：节身份（'src'＝编译源码过滤节・'doc'＝沙盒文档过滤节・缺席＝资源
   *  管理器节）——新建缺省名口径（new_file.v／new_file.txt）与 doc 节「新建文档」分流吃它。 */
  section?: 'src' | 'doc';
  /** 台账随操作维护（IdeShell 持有展开 Set）：目录改名＝旧前缀折到新前缀（VS Code：
   *  改名的目录保持开着）；目录删除＝旧前缀整段摘除（连同子目录的台账）。只在**成功后**调。 */
  onDirChange?: (from: string, to: string | null) => void;
  /** R370：改名成功回调 IdeShell（收 H 刀已知局限）——已开的该路径源码格/画布格随迁 retarget
   *  （⛔ 留死路径：格里的路径还指着旧名，存盘/编译都打旧枪）。只在**成功后**调；IdeShell 那头
   *  做前缀折行（文件夹改名＝其下所有已开格随迁）。R387 起统一树节也挂（改名联动不分节）。 */
  onSourceRenamed?: (from: string, to: string) => void;
  /** UI-PENDING-61-2：改名**前**的守卫。已开的 .djs 文档格若脏，改名会让 DocPanel 按新路径
   *  重读盘面、静默吞掉画布；IdeShell 在此先存旧路径（文件尚在）再放行改名。返回 false＝取消。 */
  beforeSourceRename?: (from: string, to: string) => Promise<boolean>;
}

export default function ExplorerOps({ req, onRequestDone, onChanged, projectRoot, section, onDirChange, onSourceRenamed, beforeSourceRename }: ExplorerOpsProps) {
  /** 右键菜单（目标已定——坐标＋树行 id/null＋多选集快照）。R387 起 nodeId 可 null（统一树空白菜单）。 */
  const [menu, setMenu] = useState<{ x: number; y: number; nodeId: string | null; selection: string[] } | null>(null);
  // 节尾 transient 错误脸（R424 批次①：手搓 ×5 收编进 useTransientNote 唯一实现——
  // 6s 自退/重入重计时/卸载摘计时器都住在 hook，这里只留两张脸的分家语义）。
  // B83：错误句同步进通知历史（就地行 6s 会退——铃铛徽章/历史面里查得到「刚才哪颗没做成」，
  //  ⛔ 弹 toast 双呈吵）。包一处＝全族入座（⛔ 每调用点加行）。
  // R1040：错误脸由 <IdeError> 统一翻人话——这里存原始串（⛔ 在 hook 里先翻，免得二次套动作）。
  const { note: opErr, flashNote: flashRaw } = useTransientNote(6000, { translate: false });
  const flash = (s: string) => { recordNoticeHistory(s, 'error'); flashRaw(s); };
  // W3／R407 步④：节尾 transient 注行（中性——固化结果那句；与错误脸分家：红条记损失要留住，
  // 这条记落点看过就该让位——各挂各的 hook 实例，计时互不干扰）。
  const { note: opNote, flashNote } = useTransientNote();

  /** 发枪：成＝先落台账/联动再刷新（树自己变＝反馈，⛔ 成功横幅）；败＝宿主拒单原文进错误脸。
   *  R387：dirs＝失效目录提示（'u' 节的增量失效链；src/doc 缺席＝全量 reload）。 */
  const run = (p: Promise<unknown>, onOk?: (res: unknown) => void, dirs?: string[]) => {
    p.then((res) => { onOk?.(res); onChanged(dirs); }).catch((e) => flash(errorText(e)));
  };
  /** 新建文档是**人主动点**的动作：宿主 init 已按后台开格（focus:false）处理，这里补一次显式激活。
   *  只认 newDoc 回包的 opened，不碰其他 init——否则又会把「后台换内容」误当开档。 */
  const focusNewDoc = (res: unknown) => {
    const opened = (res as { opened?: unknown } | null)?.opened;
    if (typeof opened === 'string' && opened) requestIdeOpen({ kind: 'doc', path: opened, name: opened });
  };
  /** R387：多文件批量发枪（统一树粘贴用）——逐颗走、失败收集（⛔ 一颗失败全停）；返回失败清单
   *  （闪脸归调用方——字面量键在调用方，i18n 完备性闸扫字面量）＋失效目录汇总照递
   *  （dirs＝目标＋各源父层，由调用方算好递进）。 */
  const runMany = async (items: Array<{ label: string; go: () => Promise<unknown> }>, dirs: string[]) => {
    const failures: string[] = [];
    for (const it of items) {
      try { await it.go(); }
      catch (e) { failures.push(`${it.label}：${errorText(e)}`); }
    }
    onChanged(dirs);
    return failures;
  };

  // 触发信封接枪：direct＝直开输入框（节头/空态动作钮）；否则摆菜单。接住即清（⛔ 同一枪接两次）。
  // R452／#221（低③/低④）：kind 窄化 'u' 后跨节 req 不存在（每棵树 opReq 本地）——旧守卫的
  // `req.kind !== kind` 恒假，简化为 `if (!req) return;`；direct 'new-file' 按 section 分流
  // （doc 节＝「新建文档」通道・R666g F2 起落点随 dir）；其余 direct＝R666g F3 的行键盘族。
  useEffect(() => {
    if (!req) return;
    if (req.direct === 'new-file') void openNamePrompt({ mode: section === 'doc' ? 'new-doc' : 'new-file', dir: null });
    else if (req.direct === 'new-folder') void openNamePrompt({ mode: 'new-folder', dir: null });
    else if (req.direct) void runDirect(req.direct, req.nodeId, req.selection ?? (req.nodeId ? [req.nodeId] : []));
    else setMenu({ x: req.x ?? 8, y: req.y ?? 8, nodeId: req.nodeId, selection: req.selection ?? [] });
    onRequestDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- effect [req]：onRequestDone 是父渲染期闭包，req 一变即重接；section 实例期内恒定（父按 sectionId 定死）
  }, [req]);

  /** R387：多选集 → 统一树路径对（isDir 判据随 id 族走——dir:u: 前缀＝目录）。note: 伪行⛔ 是
   *  操作对象（disableSelect 已挡它进 selectedIds——这颗是第二道；relOfUnifiedId 认得它的 rel，
   *  滤掉＝对「只列出前 n 项」那句话做删除/复制＝荒谬）。 */
  const unifiedSelInfo = (selection: string[]): Array<{ rel: string; isDir: boolean }> => {
    const out: Array<{ rel: string; isDir: boolean }> = [];
    for (const id of selection) {
      if (id.startsWith('note:')) continue;
      const rel = relOfUnifiedId(id);
      if (rel !== null) out.push({ rel, isDir: id.startsWith('dir:u:') });
    }
    return out;
  };

  /** R387：统一树删除确认（目录颗数＝childrenOf 直读直接子层——递归数⛔ node_modules 会炸；
   *  帽咬着＝「至少」口径；读不出＝count -1＝诚实「数不清」）。多选＝一颗确认框删全选集。
   *  批次B：两段式语义走 showConfirm 句柄的 update——直读回来前先摆「数不清」，读成即原地
   *  换真话（⛔ 关旧弹新，焦点不闪）；直读失败＝保住那句数不清。update 打在已结算请求上＝
   *  no-op（顺带收掉旧 state 形态「取消后计数回来又重弹一张」的隐性 bug）。 */
  const openUnifiedDelete = async (selInfo: Array<{ rel: string; isDir: boolean }>) => {
    if (selInfo.length === 0) return;
    if (selInfo.length > 1) { void openDeleteConfirm({ mode: 'delete', targets: selInfo.map((s) => s.rel), isDir: false, count: 1, cap: false, dirRels: selInfo.filter((s) => s.isDir).map((s) => s.rel) }); return; }
    const { rel, isDir } = selInfo[0];
    if (!isDir) { void openDeleteConfirm({ mode: 'delete', targets: [rel], isDir: false, count: 1, cap: false }); return; }
    const d: Extract<DialogState, { mode: 'delete' }> = { mode: 'delete', targets: [rel], isDir: true, count: -1, cap: false };
    const h = showConfirm(deleteConfirmOpts(d));   // 先摆「数不清」
    try {
      const c = await bridgeChildrenOf(rel);
      d.count = c.dirs.length + c.files.length;
      d.cap = c.truncated;
      h.update({ message: deleteMessage(d) });     // 读成＝原地换真话
    } catch { /* 直读失败＝保住「数不清」那句话（⛔ 假装数清） */ }
    if (await h) commit(d, '');
  };

  /** R387：复制路径（多路径＝换行拼——VS Code 同款；工程根缺席/写剪贴板失败＝错误脸，⛔ 静默）。 */
  const copyAbsMany = async (relsToCopy: string[]) => {
    if (!projectRoot) { flash(t('没能问到工程目录，复制不了绝对路径。')); return; }
    try { await copyText(relsToCopy.map((r) => absPath(projectRoot, r)).join('\n')); }
    catch (e) { flash(t('没能写进剪贴板：{msg}', { msg: errorText(e) })); }
  };

  /** W3／R412·MAP#10：在系统文件管理器里亮出这一颗（bridgeRevealPath——桌面本地臂 revealPath）。
   *  指的名**原样交出去**，判据在宿主那颗 `api_rel`（R192／#112① 的分工：调用方指名要哪一颗，
   *  ⛔ 丢段换一颗相似的顶上还回 ok:true）；explorer 由宿主起（`explorer_select_arg`＋`fx.open_path`
   *  ＝R212 那两条腿，本刀⛔ 新写机制・⛔ 动契约・⛔ 引 opener 插件）。
   *  ⚠ 屏幕上到底开出那扇 OS 窗⛔ 是这一层能证的（假浏览器里没有 OS）＝真机点验那一格；
   *  这里能钉的是那一发真发到宿主边界＋拒单时宿主原文进现成那颗错误脸（⛔ "按了没反应"）。 */
  const reveal = async (rel: string) => {
    try { await bridgeRevealPath(rel); } catch (e) { flash(errorText(e)); }
  };

  /** R456／报障⑦：绑定组 5 项的公共宿主依赖（结果进中性注行、错误进错误脸、表改动刷新目录）。
   *  打开配置走 ideBus kind:'src'（IdeShell 订阅→openSource；.json 域外文件由 SourcePanel 走 readAnyText）。 */
  const bindingDeps: BindingActionDeps = {
    note: flashNote,
    openFile: (path) => requestIdeOpen({ kind: 'src', path }),
    onChanged: (dirs) => onChanged(dirs),
  };
  /** 绑定动作的异步包装：结算结果给 flashNote，宿主拒单原文给 flash（与 run 同款两张脸分家）。 */
  const bindingGo = (p: Promise<string | void>) => {
    void p.then((msg) => { if (msg) flashNote(msg); }).catch((e) => flash(errorText(e)));
  };

  /** W3／R407 步④：固化自动绑定（bridgeMaterializeBindings——bindings.materialize 的桌面脸）。
   *  结果（固化清单/没有需要固化的）进节尾注行；有固化 ⇒ 失效文档目录（目录表落那层——树里那张
   *  .verilogviz.json 自己变就是反馈）；宿主拒单（读不到/坏 json/坏 doc）＝错误脸原文（run 同款）。 */
  const materialize = async (rel: string) => {
    try {
      const r = await bridgeMaterializeBindings(rel);
      flashNote(r.done.length
        ? t('已固化 {count} 条自动绑定进该目录的 {file}：{list}', { count: r.done.length, file: '.verilogviz.json', list: r.done.slice(0, 3).join('、') }) + (r.done.length > 3 ? '…' : '')
        : t('没有需要固化的自动绑定（未录入的要么已按记录走，要么无同名可解）。'));
      if (r.done.length > 0) onChanged([parentDirOf(rel)]);
    } catch (e) { flash(errorText(e)); }
  };

  /** R387：粘贴主人（语义见文件头注）。dir＝落点目录（''＝工程根）。 */
  const pasteInto = async (dir: string) => {
    if (!clipRef.current) return;
    const c = clipRef.current;
    let taken: Set<string>;
    try {
      const listing = await bridgeChildrenOf(dir);
      taken = new Set<string>([...listing.dirs.map((d) => d.name), ...listing.files.map((f) => f.name)]);
    } catch (e) { flash(t('粘贴目标目录没能读出来：{msg}', { msg: errorText(e) })); return; }
    const items: Array<{ label: string; go: () => Promise<unknown> }> = [];
    const srcParents: string[] = [];
    const blocked: string[] = [];
    for (const p of c.paths) {
      const name = nameOfPath(p);
      if (c.mode === 'cut') {
        const to = dir ? `${dir}/${name}` : name;
        if (to === p) continue;   // 原位剪切粘贴＝no-op（VS Code 同款）。
        // 审查 N1：⛔ 移进自己/自己子树（拖拽链有 isDescendantTarget 事前禁落，粘贴链旧码没有——
        // 撞上的是宿主原始 OS 错＝错归因脸）。判据与拖拽同一颗主人（大小写护栏随它）。
        if (isDescendantTarget(p, dir)) { blocked.push(name); continue; }
        srcParents.push(parentDirOf(p));
        items.push({ label: name, go: () => bridgeRenamePath(p, to) });   // 移动保持原名——撞名＝宿主拒单进收集（⛔ 原名让位）
      } else {
        // C4（KNOWN_ISSUES 三-2）：复制进自己/自己子树同挡——旧形只挡剪切，复制会造出
        // a/copy-of-a 嵌套副本（VS Code 同款拒绝）；判据与剪切同一颗主人。
        if (isDescendantTarget(p, dir)) { blocked.push(name); continue; }
        const to = conflictFreeCopyName(name, taken);
        taken.add(to);
        items.push({ label: name, go: () => bridgeCopyPath(p, to) });
      }
    }
    const failures = await runMany(items, [dir, ...srcParents]);
    // hunt-M3：「剪贴板保留」并进同一句（⛔ 另发一颗 flash 盖掉失败清单——单 toast 后盖前）。
    const keepNote = c.mode === 'cut' && (failures.length > 0 || blocked.length > 0) ? t('（剪贴板保留着——没移走的可再粘一次）') : '';
    if (failures.length > 0) flash(t('有 {n} 颗没能粘贴：', { n: failures.length }) + failures.slice(0, 3).join('；') + (failures.length > 3 ? '…' : '') + keepNote);
    else if (blocked.length > 0) flash((c.mode === 'cut' ? t('不能把文件夹移进它自己里面。') : t('不能把文件夹复制进它自己里面。')) + keepNote);   // 事前拦的实话（两族各一句——动作说错＝错归因）
    // hunt-M3：剪切清板只在**全成**时——有颗没移走（宿主拒单/被子树判拦下）＝板留着（源还在原地，
    //  板说「已剪待粘」却空了＝剪贴板失忆，重试还得重新剪；blocked/failures 的颗重试时撞宿主
    //  拒单＝吵但安全）。copy 恒保留（VS Code 同款）。
    if (c.mode === 'cut' && clipRef.current === c && failures.length === 0 && blocked.length === 0) clipRef.current = null;
  };

  /** R666g（F3 键盘哑）：行键盘那一族动作的落点——与右键菜单**同一批函数**（⛔ 在树那头另写一套
   *  动作＝两册漂移）。判据照菜单口径：重命名多选不适用；粘贴落点＝目录行本身/文件行父目录/空白根。 */
  const runDirect = (op: 'rename' | 'delete' | 'copy' | 'cut' | 'paste', nodeId: string | null, selection: string[]): void => {
    const sel = unifiedSelInfo(selection.length > 0 ? selection : nodeId ? [nodeId] : []);
    if (sel.length === 0) return;
    if (op === 'rename') {
      if (sel.length > 1) return;                                  // 多选⛔改名（与菜单 disabled 同判据）
      void openNamePrompt({ mode: 'rename', from: sel[0].rel, name: nameOfPath(sel[0].rel) });
      return;
    }
    if (op === 'delete') { void openUnifiedDelete(sel); return; }
    if (op === 'copy' || op === 'cut') { clipRef.current = { mode: op, paths: sel.map((s) => s.rel) }; return; }
    if (nodeId === null) { void pasteInto(''); return; }
    const target = nodeId.startsWith('dir:u:') ? dirOfId(nodeId, 'u') : parentDirOf(relOfUnifiedId(nodeId) ?? '');
    void pasteInto(target);
  };

  /** R666g（F4 快照死账）：删掉的档从 `.vv/snapshots/` 拿回的那颗入口——两壳既有 RPC（listSnapshots／
   *  restoreSnapshot，R289 落的名册）此前在 explorer 面零消费＝网罩住了、人按不到（删除确认句自认
   *  「界面没恢复入口」）。列版→挑版→退回→失效父目录，全走现成腿，⛔ 新造宿主能力。 */
  const restoreFromSnapshot = async (prefill: string): Promise<void> => {
    const rel = await showInput({ title: t('从快照恢复——哪一颗文件？'), value: prefill, confirmLabel: t('列出版本') });
    if (rel === undefined || rel.trim() === '') return;
    const clean = rel.trim().split('\\').join('/');
    let list: SnapshotList;
    try { list = await (await getHost()).listSnapshots(clean); } catch (e) { flash(errorText(e)); return; }
    if (list.versions.length === 0) {
      flashNote(list.indexPresent ? t('这颗文件没留过快照。') : t('这台工程还没留过快照账。'));
      return;
    }
    const pick = await showPick({
      title: t('退回哪一版（{rel}{trunc}）', { rel: clean, trunc: list.truncated ? t('・已达读取上限') : '' }),
      items: list.versions.map((v) => ({
        id: String(v.seq),
        label: t('第 {seq} 版・{when}', { seq: v.seq, when: new Date(v.at).toLocaleString() }),
        description: v.present ? t('旧文 {n} 字节', { n: v.oldBytes }) : t('旧文没能落盘（档记着字节数 {n}）', { n: v.oldBytes }),
      })),
    });
    if (!pick) return;
    try {
      await (await getHost()).restoreSnapshot(clean, Number(pick.id));
      flashNote(t('已退回 {rel} 的第 {seq} 版。', { rel: clean, seq: pick.id }));
      onChanged([parentDirOf(clean)]);
    } catch (e) { flash(errorText(e)); }
  };

  /**
   * R387：统一树菜单——三节唯一正主（R452／低③：R369 两节菜单 menuItems 死分支已整删——
   * 三节全统一树后没人挂它）。行/空白同一颗组装（nodeId=null＝空白/节头）；「粘贴」可用态＝
   * 开菜单那一刻的剪贴板快照。id＝R241 稳定锚（`data-vv-item` 渲染链由 ContextMenu.tsx 钉住），
   * 活闸/尺都按它认项，⛔ 按上屏文案认。
   */
  const unifiedMenuItems = (nodeId: string | null, selection: string[]): ContextMenuItem[] => {
    const selInfo = unifiedSelInfo(selection.length > 0 ? selection : nodeId ? [nodeId] : []);
    // R452／#221（低④）：「新建文件」项按 section 分流——doc 节换「新建文档」（bridgeNewDoc：
    // createFile ⛔ .djs 的 R369 分工；newDoc 恒落工程根＝在案局限，dir 参数不吃）。其余节＝
    // createFile（任意扩展名——白名单让位给宿主拒单）。
    const newFileItem = (dir: string | null): ContextMenuItem => section === 'doc'
      ? { id: 'explorer-new-file', label: t('新建文档'), action: () => { void openNamePrompt({ mode: 'new-doc', dir }); } }
      : { id: 'explorer-new-file', label: t('新建文件'), action: () => { void openNamePrompt({ mode: 'new-file', dir }); } };
    if (nodeId === null) {
      // 空白/节头（VS Code explorer 空白右键形）：新建×2／粘贴（落工程根）／刷新（全清重取根）。
      return [
        newFileItem(null),
        { id: 'explorer-new-folder', label: t('新建文件夹'), action: () => { void openNamePrompt({ mode: 'new-folder', dir: null }); } },
        { label: '---' },
        { id: 'explorer-paste', label: t('粘贴'), disabled: !clipRef.current, action: () => { void pasteInto(''); } },
        // R666g（F4）：删掉的档从这里拿回（预填＝最近删的那颗）。
        { id: 'explorer-restore', label: t('从快照恢复…'), action: () => { void restoreFromSnapshot(lastDeletedRel); } },
        { id: 'explorer-refresh', label: t('刷新'), action: () => onChanged(['']) },
      ];
    }
    const isDir = nodeId.startsWith('dir:u:');
    const rel = isDir ? dirOfId(nodeId, 'u') : relOfUnifiedId(nodeId) ?? '';
    const targetDir = isDir ? rel : parentDirOf(rel);
    const multi = selInfo.length > 1;
    const relsOf = selInfo.map((s) => s.rel);
    const items: ContextMenuItem[] = [
      newFileItem(targetDir),
      { id: 'explorer-new-folder', label: t('新建文件夹'), action: () => { void openNamePrompt({ mode: 'new-folder', dir: targetDir }); } },
      { label: '---' },
      { id: 'explorer-rename', label: t('重命名'), disabled: multi, action: () => { void openNamePrompt({ mode: 'rename', from: rel, name: nameOfId(nodeId) }); } },
      { id: 'explorer-delete', label: t('删除'), danger: true, action: () => { void openUnifiedDelete(selInfo); } },
      { label: '---' },
      { id: 'explorer-copy-path', label: t('复制路径'), action: () => { void copyAbsMany(relsOf); } },
      // R412／MAP#10：亮一颗（explorer 一次只能选一颗，多选＝灰掉——与「重命名」同一颗 `multi` 判据，
      // ⛔ 默默只亮第一颗＝屏幕上出现的不是用户点的那一堆）。
      { id: 'explorer-reveal', label: t('在文件管理器里显示'), disabled: multi, action: () => { void reveal(rel); } },
      { id: 'explorer-copy', label: t('复制'), action: () => { clipRef.current = { mode: 'copy', paths: relsOf }; } },
      { id: 'explorer-cut', label: t('剪切'), action: () => { clipRef.current = { mode: 'cut', paths: relsOf }; } },
      { id: 'explorer-paste', label: t('粘贴'), disabled: !clipRef.current, action: () => { void pasteInto(targetDir); } },
      // R666g（F4）：行面同颗入口（文件行预填自己＝退回这颗的旧版；目录行交空白/根那颗的账〔逐颗退〕；多选⛔——逐颗挑没意义）。
      { id: 'explorer-restore', label: t('从快照恢复…'), disabled: multi, action: () => { void restoreFromSnapshot(isDir ? '' : rel); } },
    ];
    // 绑定域专属块（!isDir）：可绑域行（isBindablePath——.djs／.v/.sv/.vh）长「固化自动绑定」
    // （W3 步④）；.djs 再长角色两颗（R387——bridgeSetDocRole：'part'＝进部件注册表〔门注册表
    // 按文件名认〕，'circuit'＝退回普通电路文档；角色不动的盘面清单⇒无失效目录提示）。
    if (!isDir && isBindablePath(rel)) {
      items.push({ label: '---' });
      // R456／报障⑦：对齐 extension/package.json 的 explorer/context 绑定组（5 项）。
      // 旧形只有「固化自动绑定」一颗＝用户实感「右键绑定系统完全没做好」。两级弹窗/审计/写全/
      // 打开配置四颗由 bindingMenu.ts 复用既有 RPC 实现，⛔ 新造宿主能力。
      items.push(
        { id: 'explorer-bind-parts', label: t('部件绑定…'), action: () => bindingGo(openBindingPicker(rel, bindingDeps)) },
        { id: 'explorer-audit-bindings', label: t('检查绑定完整性'), action: () => bindingGo(auditBindings(rel)) },
        { id: 'explorer-complete-bindings', label: t('写全绑定配置'), action: () => bindingGo(completeBindings(rel, bindingDeps)) },
        { id: 'explorer-open-binding-config', label: t('打开绑定配置'), action: () => bindingGo(openBindingConfig(rel, bindingDeps)) },
      );
      if (/\.djs$/i.test(rel)) {
        items.push(
          { id: 'explorer-role-part', label: t('设为部件'), action: () => run(bridgeSetDocRole(rel, 'part')) },
          { id: 'explorer-role-circuit', label: t('取消部件'), action: () => run(bridgeSetDocRole(rel, 'circuit')) },
        );
      }
      items.push({ id: 'explorer-materialize', label: t('固化自动绑定'), action: () => { void materialize(rel); } });
    }
    return items;
  };

  /** 输入框提交（新建/重命名）。⚠ 重命名只做**同目录**改名（to＝原目录＋新名）；跨目录移动＝拖拽
   *  （UnifiedTree.onMove——renamePath 逐颗）与剪切粘贴。R452／低③：kind 窄化 'u' 后失效目录
   *  提示恒给（旧的 src/doc 全量 reload 死路已删——onChanged 只剩缓存失效链一条路）。 */
  const commit = async (d: DialogState, v: string) => {
    if (d.mode === 'new-file' || d.mode === 'new-folder') {
      const rel = d.dir ? `${d.dir}/${v}` : v;
      const dirs = [d.dir ?? ''];
      // 2026-12-08 真机：资源管理器「新建文件」里敲 .djs 被 createFile 专拒（.djs 是画布文档域，
      // 建画布归 newDoc）。这里按落点名分流：`.djs` 直接走桥的 newDoc（补扩展名/重名递增/当场开档），
      // 不再让用户对着 BAD_REQUEST 去猜该切到「沙盒文档」节。其余扩展名仍走 createFile。
      if (d.mode === 'new-file' && /\.djs$/i.test(rel)) {
        run(bridgeNewDoc(rel), focusNewDoc, dirs);
      } else {
        run(d.mode === 'new-file' ? bridgeCreateFile(rel) : bridgeCreateFolder(rel), undefined, dirs);
      }
    } else if (d.mode === 'new-doc') {
      // R666g（F2）：落点随 dir 走——name 带目录段（两壳同口径：sanitize 保段、unique_name 只动末段、
      // 父链自动建），旧形恒落工程根＝目录行上摆「新建文档」是句谎。open_doc 推送仍归宿主自家的事。
      // R532·U11 换代：失效链跟着真实落点目录（⛔ 恒根——子目录建档后根层刷新照旧漏新档）。
      const rel = d.dir ? `${d.dir}/${v}` : v;
      run(bridgeNewDoc(rel), focusNewDoc, [d.dir ?? '']);
    } else if (d.mode === 'rename') {
      const to = d.from.slice(0, d.from.length - d.name.length) + v;
      // UI-PENDING-61-2：脏 .djs 文档格先存后改。文件此刻还在旧路径，保存是真落盘；存不成/
      // 用户取消＝不发改名枪（改名后再存旧路径已经不存在，只能丢内容或写错档）。
      if (beforeSourceRename) {
        let proceed = false;
        try { proceed = await beforeSourceRename(d.from, to); }
        catch (e) { flash(errorText(e)); return; }
        if (!proceed) return;
      }
      // R370：成功后两路回调——台账（目录展开态随迁）＋改名联动（已开的源码格/画布格 retarget，
      // ⛔ 留死路径）。都在 run 的成功路径上（宿主拒单＝两路都⛔ 走）。失效新旧两父层＋联动已开格
      // （改名联动不分节）。
      const dirs = [parentDirOf(d.from), parentDirOf(to)];
      run(bridgeRenamePath(d.from, to), () => { onDirChange?.(d.from, to); onSourceRenamed?.(d.from, to); }, dirs);
    } else if (d.mode === 'delete') {
      if (d.targets.length === 1) {
        const tg = d.targets[0];
        const dirs = [parentDirOf(tg)];
        // R666g（F4）：删成才记账——「从快照恢复…」的预填吃这一颗（⛔ 没删成也改账）。
        run(bridgeDeletePath(tg), () => { lastDeletedRel = tg; if (d.isDir) onDirChange?.(tg, null); }, dirs);
      } else {
        // R387：多选删除——逐颗走、失败收集（runMany）；目录删除的台账摘除按颗补（成功一颗摘一层）。
        // hunt-M4：按颗判目录凭 dirRels（isDir 在多选恒 false〔openUnifiedDelete L234〕——旧码判
        //  d.isDir＝承诺「按颗补」一次都没跑过，删掉的目录在展开台账里留死 rel）。
        void (async () => {
          const items = d.targets.map((tg) => ({ label: nameOfPath(tg), go: () => bridgeDeletePath(tg) }));
          const failures: string[] = [];
          const okDirs = new Set<string>();
          for (let i = 0; i < items.length; i++) {
            try { await items[i].go(); if (d.isDir || d.dirRels?.includes(d.targets[i])) onDirChange?.(d.targets[i], null); else lastDeletedRel = d.targets[i]; okDirs.add(parentDirOf(d.targets[i])); }
            catch (e) { failures.push(`${items[i].label}：${errorText(e)}`); }
          }
          if (failures.length > 0) flash(t('有 {n} 颗没能删除：', { n: failures.length }) + failures.slice(0, 3).join('；') + (failures.length > 3 ? '…' : ''));
          onChanged([...okDirs]);
        })();
      }
    }
  };

  /** 删除确认框的正文（各形一句真话）。R666g（F4）：恢复入口已接上（空白/行右键「从快照恢复…」
   *  走现成 listSnapshots/restoreSnapshot 两腿）——措辞从「没有入口」换成「逐颗拿回」的正话；
   *  快照网按**颗**留档，目录删除＝里面的文件各留各的（⛔ 夸大"整夹一键回"）。
   *  统一树口径＝childrenOf 直读直接子层（项——递归数⛔ node_modules 会炸）；R452／低③ 起
   *  src/doc 的全量清单口径（「颗文件」）随死分支摘除——所有删除确认都走直读这一条路。 */
  const deleteMessage = (d: Extract<DialogState, { mode: 'delete' }>) => {
    if (d.targets.length > 1) return t('删除前宿主会留一版快照档，事后可以从空白右键「从快照恢复…」逐颗拿回。');
    if (!d.isDir) return t('删除前宿主会留一版快照档，事后可以从空白右键「从快照恢复…」逐颗拿回。');
    if (d.count === 0) return t('这是个空文件夹——整夹删除，没有可留档的内容。');
    if (d.count < 0) return t('文件夹会整夹删掉（清单没能读出，数不清里面有几项）。删除前宿主会留一版快照档，事后可以从空白右键「从快照恢复…」逐颗拿回。');
    return d.cap
      ? t('文件夹会连里面的至少 {n} 项一起删掉（达到读取上限，数不全）。删除前宿主会留一版快照档，事后可以从空白右键「从快照恢复…」逐颗拿回。', { n: d.count })
      : t('文件夹会连里面的 {n} 项一起删掉（直读清单）。删除前宿主会留一版快照档，事后可以从空白右键「从快照恢复…」逐颗拿回。', { n: d.count });
  };

  /** 批次B：新建/重命名输入框走 QuickInput 服务层（原 PromptDialog 形态逐字保留——标题/缺省名/
   *  确定钮同旧；主干预选、Enter 提交、ESC 取消、data-vv-ok/cancel 锚都在服务层白得）。
   *  取消＝undefined＝不发枪（旧态＝关对话框不发枪，同义）。 */
  const openNamePrompt = async (d: DialogState) => {
    const v = await showInput({
      title: d.mode === 'rename' ? t('重命名') : d.mode === 'new-folder' ? t('新建文件夹') : d.mode === 'new-doc' ? t('新建文档') : t('新建文件'),
      value: d.mode === 'rename' ? d.name : d.mode === 'new-folder' ? 'new_folder' : d.mode === 'new-doc' ? 'circuit' : newFileDefaultName(section),
      confirmLabel: t('确定'),
    });
    if (v !== undefined) commit(d, v);
  };

  /** 删除确认框的选项（标题/正文/明细——两段式「换真话」时 update 也按它重算 message）。 */
  const deleteConfirmOpts = (d: Extract<DialogState, { mode: 'delete' }>): ConfirmBoxOptions => ({
    danger: true,
    // 多选＝「选中的 {n} 项」（VS Code 同款一颗确认框删全选集）；单选＝原名。
    title: d.targets.length > 1 ? t('永久删除选中的 {n} 项？', { n: d.targets.length }) : t('永久删除 {name}？', { name: nameOfPath(d.targets[0]) }),
    message: deleteMessage(d),
    detail: d.targets.length > 1 ? d.targets.slice(0, 3).join('、') + (d.targets.length > 3 ? '…' : '') : d.targets[0],
    confirmLabel: t('删除'),
  });

  /** 删除确认走服务层；回包里的 removed 数量事后不必展示（任务契约）——树的刷新就是反馈。 */
  const openDeleteConfirm = async (d: Extract<DialogState, { mode: 'delete' }>) => {
    if (await showConfirm(deleteConfirmOpts(d))) commit(d, '');
  };

  return (
    <>
      {/* 节尾 transient 错误行（宿主拒单原文——6s 自退；住量高的 .ide-sec-body 之外，
          .ide-sec-truncated 同一条纪律：⛔ 进树体测量盒）。 */}
      {/* W3 步④：节尾 transient 注行（中性——固化结果那句，6s 自退；与错误脸同住量高的
          .ide-sec-body 之外，⛔ 进树体测量盒——.ide-sec-truncated 同一条纪律）。 */}
      {opNote && <p className="ide-op-note" role="status" data-workbench-op-note>{opNote}</p>}
      {opErr && <IdeError error={opErr} context="explorer" compact data-workbench-op-error="" />}
      {menu && (
        <ContextMenu x={menu.x} y={menu.y} menuId="explorer-ops" onClose={() => setMenu(null)}
          items={unifiedMenuItems(menu.nodeId, menu.selection)} />
      )}
      {/* 批次B：新建/重命名/删除确认的对话框⛔在本组件持 state——弹框归 QuickInput 服务层
           （<QuickInputLayer> 住 main.tsx，portal 到 body）；这里的 openNamePrompt/openDeleteConfirm/
           openUnifiedDelete 只管组装请求与发枪。缺省名口径（R452／中③）：src 节 new_file.v（过
           isVerilogPath 域界——.txt 会被该节过滤器滤走）；资源管理器节 new_file.txt（任意扩展名
           已放开——白名单让位给宿主拒单，用户敲别的后缀＝宿主拒单原文进错误脸，⛔ 前端自设白名单
           第二权威）；doc 节「新建文档」走 newDoc 通道（补 .djs）；夹 new_folder。连开同形框的
           重挂语义由服务层请求 id 天然保证（每弹必是新请求）。 */}
    </>
  );
}
