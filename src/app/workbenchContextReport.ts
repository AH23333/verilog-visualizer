/**
 * R441／#205：工作台上下文上行（sys.ctxSnapshot 交真相的 webview 侧）——
 * 「现场是什么」三面（活动编辑器/粘滞文本/页签组）随 dockview 事件防抖推给宿主。
 *
 * 为什么要有这颗：桌面工作台明明在场，宿主对 agent 恒答「什么都没有」
 * （activeEditor/lastTextUri/visibleTabs 恒 null/[]）＝过期假话。修法＝上行通道：
 * collect 现问（⛔ 快照——发话那一刻读 dockview 真源）＋reporter 防抖合流（事件连拍
 * 一推——dockview 拖动布局时 onDidLayoutChange 连发，逐拍推＝RPC 洪水）＋宿主进程级
 * 槽收着折进 ctxSnapshot。工作台缺席（boot 窗/重载窗）＝宿主清槽回旧诚实值——两面都是真话。
 *
 * 三面形状镜像扩展壳真相（extension/src/toolsDomain.ts——两壳同键同语义）：
 *  · kind 三值：'editor'（src: 格）／'custom:verilogViz.doc'（doc 格——扩展壳 custom
 *    editor 的 DOC_VIEW_TYPE 同串）／'other'（画布/欢迎/AI/快捷键那族）；
 *  · label 剥 `● ` 脏前缀（syncDirtyTitle 契约——脏标记⛔ 混进给 agent 的页签名）；
 *  · activeEditor ⛔ 粘性（VS Code activeTextEditor 同语义——活动格是画布就是 null），
 *    lastTextUri 粘滞（workbenchFocus 台账同款：非 src 格抢焦点不清）。
 */
import type { DockviewApi } from 'dockview-react';
import { bridgeReportWorkbenchContext, type WorkbenchCtxReport } from '../lib/host/desktop';
import { currentFocus, sourceEditorById } from './workbenchFocus';

/** 防抖窗（毫秒）——尾沿：窗内事件连拍合流成一颗上行。 */
export const WORKBENCH_REPORT_DEBOUNCE_MS = 150;

/** doc 格的 kind：扩展壳 custom editor 的 DOC_VIEW_TYPE 同串（extension/src/customEditors.ts——
 *  两壳同键形状的镜像；桌面侧⛔ import 扩展壳 ⇒ 字面镜像＋本注指路）。 */
const DOC_TAB_KIND = 'custom:verilogViz.doc';

/** 剥 tab 标题的 `● ` 脏前缀（syncDirtyTitle 契约——脏是 UI 态，页签名⛔ 混进去）。 */
function stripDirtyPrefix(title: string): string {
  return title.replace(/^● /, '');
}

/** 面板 id → kind 三值（镜像扩展壳：custom editor/'editor'/'other'）。 */
function kindOfPanelId(id: string): string {
  if (id.startsWith('src:')) return 'editor';
  if (id === 'doc') return DOC_TAB_KIND;
  return 'other';
}

/** 三面现读（纯函数——发话那一刻的数据源；⛔ 缓存：上下文快照＝过期假话的正主）。
 *  activeEditor 按活动格 id 现问台账（键＝面板 id ⛔ path——改名 retarget 后 id 只读照旧）。 */
export function collectWorkbenchContext(api: DockviewApi): WorkbenchCtxReport {
  const active = api.activePanel ?? null;
  let activeEditor: { path: string; languageId: string } | null = null;
  if (active && active.id.startsWith('src:')) {
    const ed = sourceEditorById(active.id);
    const path = ed?.path() ?? '';
    if (path) activeEditor = { path, languageId: ed?.language?.() ?? 'plaintext' };
  }
  return {
    activeEditor,
    lastTextUri: currentFocus()?.path ?? null,
    visibleTabs: api.panels.map((p) => ({
      label: stripDirtyPrefix(p.title ?? ''),
      kind: kindOfPanelId(p.id),
      active: p.api.isActive,
    })),
  };
}

/** reporter 面：fire＝约一拍防抖上行；stop＝取消挂起＋推 null 清槽（卸载/换根——
 *  旧上下文留宿主＝下一发 ctxSnapshot 报过期假话）。 */
export interface WorkbenchReporter { fire(): void; stop(): void }

/** 建一颗 reporter（push 注入＝node 环境可测；缺省＝真桥 fire-and-forget）。
 *  ⚠ 每颗 api 一颗 reporter（IdeShell [api] effect 建一收一——StrictMode 双挂安全：
 *  stop 推清槽后重挂 fire 新拍）。 */
export function createWorkbenchReporter(api: DockviewApi, push: (ctx: WorkbenchCtxReport | null) => void = bridgeReportWorkbenchContext): WorkbenchReporter {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    fire() {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => { timer = null; push(collectWorkbenchContext(api)); }, WORKBENCH_REPORT_DEBOUNCE_MS);
    },
    stop() {
      if (timer !== null) { clearTimeout(timer); timer = null; }
      push(null);
    },
  };
}
