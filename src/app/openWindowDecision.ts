/**
 * 批次⑭／⑮ §6-B：桌面壳"在哪一扇窗打开"那条臂——最近项目／打开文件夹／重开当前根**共用**这一颗
 * （决策取舍住 `shared/windowOpenMode.ts`，这里只编排"读档→（问）→记住→执行"，⛔ 各入口各写一套）。
 *
 * 「本窗口打开」＝同窗换根（Rust 已落地 aef7b7f：`main.rs::swap_project_root`——原子切换，
 * 失败＝旧根原样，⛔ 半切换）。时序（设计 §5）：closeGuard（脏文档三选一，取消＝⛔ 不换根）
 * → 换根枪 → 成功后的重置序列住 IdeShell（root-swapped 事件腿——dockview/树/沙盒的主人在那边，
 * ⛔ 在这里隔空摆布局）；失败按 `why` 小码出可操作文案（映射主人＝`rootSwap.ts`，单测真跑）。
 *
 * ⚠ 诚实回退（用户红线，⛔ 摘）：桥/命令不在场（旧壳构建、浏览器预览）＝照批次⑭ 那句「暂未支持」明示
 * 再走新窗——⛔ 崩、⛔ 静默变新窗、⛔ 假装换根成功。R455：「打开工程文件夹…」的选框改走
 * `pick_project_folder` 命令（挑完把路径带回 TS＝backlog §6-B 那颗「需要回路径的选框 RPC」已接）；
 * R666f（D-b）把两脸拆开：**用户取消（null）＝这件事没发生**（⛔ 再弹第二颗框——旧形取消后照走
 * honestFallback→无根 vvh_open_project→宿主又开框＝取消一次被问两次）；**命令不在场（旧构建）＝回退脸照实说**。
 *
 * ⚠ 文件那一颗键（`window.openFilesInNewWindow`）：桌面壳的"从外部开一扇文件窗"归 Rust spawn 路
 * （双击 .djs／命令行带参），TS 侧查无消费臂＝⛔ 在这里假接线；决策函数照管 kind='file'（单测在案），
 * 扩展壳那颗由 VS Code 宿主自家兑现。挂账见 backlog §6-B。
 */
import { t } from '../i18n';
import { desktopInvoke } from '../lib/host/desktop';
import { showPickWithRemember, type QuickPickItem } from './quickInput/quickInputService';
import { loadWindowOpenModes } from './windowOpenModeReader';
import { decideOpenWindow, modeForRememberedChoice, userWindowModeKey, type OpenKind, type OpenWindowMode } from '../../shared/windowOpenMode';
import { isSwapRejection, swapFailureMessage, type RootSwapOk } from './rootSwap';

/** 同窗换根的壳侧挂钩（IdeShell 挂载即注、卸载摘——⛔ 本文件直摸 dockview，布局主人留在壳侧）。 */
export interface RootSwapHooks {
  /** 换根前的脏守卫：脏格走 `closePanelsGuarded`（保存/丢弃＝关格，取消或保存不成＝中止）。
   *  回 false＝用户没点头＝⛔ 换根（干净格原样留着、旧根照常可用——⛔ 半死状态）。 */
  guardDirtyClose: () => Promise<boolean>;
}
let swapHooks: RootSwapHooks | null = null;
export function registerRootSwapHooks(hooks: RootSwapHooks | null): void { swapHooks = hooks; }

export interface OpenProjectOutcome {
  /** 用户 Esc／点遮罩取消＝true＝⛔ 打开任何东西（询问框的取消＝这件事没发生，同 VS Code）。 */
  canceled: boolean;
  /** 诚实回退那句（选中"本窗口"而换根不可用/拿不到具体路径时非空）。 */
  honest?: string;
  /** 新窗那一枪宿主拒了（G13，22 号档）：spawn 失败折进回执——⛔ fire-and-forget＝点了没反应＋unhandled rejection。 */
  openError?: string;
  /** 「记住我的选择」没写成时宿主/盘那句（写成了＝undefined）。 */
  rememberWhy?: string;
  /** 换根失败那句（按 why 小码折出的可操作文案；旧根原样保留）。 */
  swapError?: string;
  /** 换根成功但宿主有非致命话（如「记住上次工程」没写成）——Rust 原句直上屏。 */
  swapWarning?: string;
}

/**
 * R589（C）：开窗决策那几路事实的成句——**每路一行**（⛔ 用「；」拼成一段墙）。
 * 两处调用点（桌面壳 notice／首页那条 note）共用这颗（⛔ 各写一遍＝两壳会漂，同「同名两义」那族）。
 * 为什么换行落地得动：notice 那张脸是 `white-space:pre-line`（`src/app/notice.ts:78`），
 * 首页那颗由本轮补上同一尺（`src/app/Home.tsx` 的 `data-home-open-note`）。
 * 全空＝返回 `''`（调用方据此闭嘴，⛔ 画一条空 note）。
 */
export function openOutcomeText(r: OpenProjectOutcome): string {
  return [
    r.honest,
    r.openError,
    r.swapError,
    r.swapWarning,
    r.rememberWhy ? t('记住的选择没写成（{e}）', { e: r.rememberWhy }) : '',
  ].filter(Boolean).join('\n');
}

/** 把档位写进**用户层**（R666f D-g：localStorage・跨工程恒效）。
 *  旧形走 updateConfig 写本工程的 `.vscode/settings.json`＝把全局选项写成工程态——
 *  换个没这颗档的目录又被问一遍（「记住我的选择」名不副实）。settings.json 降级为**读侧兼容**
 *  （手写值按 工程>用户 压过本档，主人＝windowOpenModeReader）；写侧⛔ 再产 'prompt' 进 VS Code 值域档（D-m）。 */
export async function writeWindowMode(kind: OpenKind, mode: OpenWindowMode): Promise<string | undefined> {
  try {
    localStorage.setItem(userWindowModeKey(kind), mode);
    return undefined;
  } catch (e) {
    return String((e as Error)?.message ?? e).slice(0, 120);
  }
}

/** 勾了「记住」＝把选择折成档位再写。 */
async function rememberWindowMode(kind: OpenKind, choice: 'newWindow' | 'currentWindow'): Promise<string | undefined> {
  return writeWindowMode(kind, modeForRememberedChoice(choice));
}

/** 新窗那一枪：await＋catch（G13，22 号档）——宿主拒单折进回执（out.openError），
 *  ⛔ fire-and-forget＝「点了没反应」＋unhandled rejection。 */
async function spawnNewWindow(root: string | undefined, out: OpenProjectOutcome): Promise<void> {
  try {
    await desktopInvoke('vvh_open_project', root ? { root } : {});
  } catch (e) {
    out.openError = String((e as { message?: string })?.message ?? e).slice(0, 200);
  }
}

/**
 * 「本窗口打开」那一臂：closeGuard → `swap_project_root` → 成功（重置走 IdeShell 的 root-swapped 事件腿）
 * ／失败（可操作文案，旧根原样可用）／命令不在场（诚实回退再走新窗）。
 * 回退的三种触发各说各的话：没具体路径（宿主弹框 TS 看不见）、壳挂钩不在（跑不了脏守卫）、
 * 桥/命令缺席（旧壳）——⛔ 拿一句"暂未支持"盖三种事实。
 */
async function swapInCurrentWindow(root: string | undefined, out: OpenProjectOutcome): Promise<OpenProjectOutcome> {
  const honestFallback = async (why?: string): Promise<OpenProjectOutcome> => {
    await spawnNewWindow(root, out);
    // 新窗那枪拒了＝⛔ 谎称「已在新窗口打开」（openError 自己会说）。
    out.honest = why ?? (out.openError ? undefined : t('本窗口打开暂未支持（同窗换根命令不在场的旧壳），已在新窗口打开。'));
    return out;
  };
  if (!root) {
    // R455／backlog §6-B 收口：向宿主「挑目录带路径回」那颗命令问一次。R666f（D-b）拆两脸——
    // 取消（回 null）＝这件事没发生，照实收兵（旧形把它折进回退腿→无根 vvh_open_project→
    // 宿主再开第二颗框＝取消一次被问两次）；命令不在场（旧构建拒单）＝回退脸照实说再走新窗。
    let picked: string | null | undefined;
    try { picked = await desktopInvoke<string | null>('pick_project_folder', {}); } catch { picked = undefined; }
    if (picked === null) return { canceled: true };
    if (picked === undefined) return honestFallback(t('没能拿到所选目录（选框命令不在场的旧构建），已在新窗口打开。'));
    root = picked;
  }
  if (!swapHooks) return honestFallback();
  // 先脏守卫再开枪：取消＝这件事没发生（⛔ 换根、⛔ 开新窗）。「记住」此刻还没落盘（R666f D-o），不必带那句。
  if (!(await swapHooks.guardDirtyClose())) return { canceled: true };
  try {
    const res = await desktopInvoke<RootSwapOk>('swap_project_root', { newRoot: root });
    if (res === undefined) return honestFallback();               // 桥没亮（旧壳/浏览器预览）
    out.swapWarning = res.warning ?? undefined;                   // 成功：重置序列＝root-swapped 事件腿（设计 §5），这里⛔ 摆布局
    return out;
  } catch (e) {
    const msg = String((e as { message?: string })?.message ?? e);
    if (!isSwapRejection(msg)) return honestFallback();           // 命令没注册（旧构建）等——⛔ 冒充换根失败
    out.swapError = swapFailureMessage(msg);                      // 已知码：Rust 已回滚保旧根，界面照常可用
    return out;
  }
}

/**
 * 打开一颗工程根（`root` 省略＝宿主弹原生选择器，选完照决策走）。
 * 最近项目行／「打开工程文件夹…」／「在新窗口打开当前工程目录」／菜单 openProject／reopenProject 全走这一颗。
 */
export async function openProjectWindow(root?: string): Promise<OpenProjectOutcome> {
  const modes = await loadWindowOpenModes();
  let decision = decideOpenWindow(modes.folder);
  let remember = false;
  if (decision === 'ask') {
    // B75：本窗口排首（父会话新一轮第一件口径「在当前窗口打开 / 新窗口打开 / 取消」——
    //  同窗换根已落地（swap_project_root），本窗口不再是回退脸的次选项）。
    const items: QuickPickItem[] = [
      { id: 'currentWindow', label: t('在本窗口打开'), description: t('换掉当前窗口的工程根') },
      { id: 'newWindow', label: t('在新窗口打开'), description: t('开一扇新窗装这份工程') },
    ];
    const res = await showPickWithRemember({
      title: root ? t('打开工程') : t('打开工程文件夹'), items, rememberLabel: t('记住我的选择，不再询问'), anchor: 'open-window-mode',
    });
    if (!res) return { canceled: true };                       // Esc／遮罩＝取消＝不打开
    decision = res.item.id === 'currentWindow' ? 'currentWindow' : 'newWindow';
    remember = res.remember;
  }
  const out: OpenProjectOutcome = { canceled: false };
  // R666f（D-o）：「记住」挪到动作**结算之后**再落——旧形先写档后开枪，取消／换根被拒／spawn 失败
  // 都照样把档钉死＝下一颗目录不问直接静默走那条没走通/没执行的路（用户的选择从未被兑现却记了账）。
  // 结算口径：取消与两类失败⛔ 记账；诚实回退记账（窗真开了，只是换了条腿——那条事实由 honest 那句自己说）。
  const settle = async (r: OpenProjectOutcome): Promise<OpenProjectOutcome> => {
    if (remember && !r.canceled && !r.swapError && !r.openError) r.rememberWhy = await rememberWindowMode('folder', decision as 'newWindow' | 'currentWindow');
    return r;
  };
  if (decision === 'currentWindow') return settle(await swapInCurrentWindow(root, out));
  await spawnNewWindow(root, out);
  return settle(out);
}
