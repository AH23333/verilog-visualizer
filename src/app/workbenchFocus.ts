/**
 * Agent 地基线·批②块⑤：**工作台焦点台账**——「当前打开的是哪颗源码格、选区在哪」的唯一真源。
 *
 * 为什么独立一颗模块（⛔ React state）：活动格是 dockview 的事实（onDidActivePanelChange），
 * 编辑器选区是 Monaco 的事实（getSelection）——两个真源都在 React 外，再养一颗 state ＝
 * 第二颗真源迟早失同步（R370 脏标记那一族的教训：基线与真源两处各说各话）。这里只做
 * 「登记→现问」的台账：SourcePanel 建格注册、关格注销；IdeShell 活动格变化记格 id；
 * AIPanel 发话那一刻 `currentFocus()` 现问（⛔ 缓存选区——用户拖到哪儿算哪儿）。
 *
 * 「当前文件」＝**最近聚焦的源码格**（粘住）：用户点进 AI 输入框时活动格是 AI 面板——
 * 若拿「活动格」直读，发话那一刻焦点永远不是源码格＝特性整颗哑掉。所以非 src 格抢焦点
 * **不清**台账（VS Code 状态栏同款粘性——焦点进 Output 也照念最后那颗编辑器）；
 * 关格注销才清（unregister 收走＝那颗文件真关掉了，焦点照实缺席）。
 *
 * 键＝**面板 id**（⛔ path）：改名 retarget 后 dockview 面板 id 只读照旧、params.path 换新——
 * path 必须现读（accessor），拿 path 当键＝改名后焦点指向已不存在的旧档（R370 改名族的坑）。
 *
 * 选区正文帽 2000 字（块⑤ §11.2）：⛔ 全文——全文进 prompt 是 token 洪水；
 * 咬了带 `truncated:true`，sidecar 排版时照实注（⛔ 静默截断冒充完整）。
 */

/** 选区正文帽（字符）。 */
export const FOCUS_SELECTION_CAP = 2000;

export interface FocusSelection {
  startLine: number;
  endLine: number;
  text: string;
  truncated: boolean;
}

export interface FocusInfo {
  /** 根相对正斜杠路径（SourcePanel params.path 现读——与事件面同形状）。 */
  path: string;
  /** 空选区（光标但没框字）＝null——「打开着」与「框了一段」分得开。 */
  selection: FocusSelection | null;
}

export interface SourceEditorEntry {
  /** 现读路径（改名 retarget 后格 id 不变、path 换——⛔ 快照）。 */
  path: () => string;
  /** 现问选区（Monaco getSelection 的读数折成 FocusSelection；空选区/问不出＝null）。 */
  selection: () => FocusSelection | null;
}

/** 台账：dockview 面板 id → 编辑器（⛔ path 当键——改名后 id 照旧 path 换，见头注）。 */
const editors = new Map<string, SourceEditorEntry>();
/** 活动 src 格的 id（''＝活动格不是源码格/还没有活动格）。 */
let activeId = '';

/** SourcePanel 建格注册（关格注销）。 */
export function registerSourceEditor(id: string, entry: SourceEditorEntry): void {
  if (!id) return;
  editors.set(id, entry);
}

/** SourcePanel 关格/卸载注销。 */
export function unregisterSourceEditor(id: string): void {
  editors.delete(id);
  if (activeId === id) activeId = '';
}

/** IdeShell onDidActivePanelChange 记活动格：**只认 src 格**（id 前缀约定＝壳 openSource 的
 *  `src:` 族）；非 src 格（AI 面板/欢迎/画布）抢焦点**不清**——「当前文件」粘住最近那颗源码格
 *  （点进 AI 输入框发话那一刻，活动格恒是 AI 面板——不粘性＝特性整颗哑掉，见头注）。 */
export function setActiveSourcePanel(id: string): void {
  if (id.startsWith('src:')) activeId = id;
}

/** 发话那一刻现问：活动格已注册 ⇒ {path, selection}（path 现读）；没开源码格/活动格不是 src/已注销 ⇒ null（照实缺席，⛔ 编一颗）。 */
export function currentFocus(): FocusInfo | null {
  const ed = activeId ? editors.get(activeId) : undefined;
  if (!ed) return null;
  const path = ed.path();
  if (!path) return null;
  return { path, selection: ed.selection() };
}

/** Monaco 选区读数 → FocusSelection（纯函数——行列 1 基照 Monaco 原数；空选区＝null；超帽截断＋truncated）。 */
export function clipSelectionText(text: string, startLine: number, endLine: number): FocusSelection | null {
  if (!text) return null;
  const truncated = text.length > FOCUS_SELECTION_CAP;
  return {
    startLine,
    endLine,
    text: truncated ? text.slice(0, FOCUS_SELECTION_CAP) : text,
    truncated,
  };
}
