/**
 * UI 拉齐批 B66：Peek 浮层（Monaco standalone 没有 VS Code 的 Peek——自建内嵌浮层，父会话第四件）。
 *
 * 接管面与共存边界（照实）：
 *   · **F12／Shift+F12 键位**＝本模块（SourcePanel 建格时 addCommand 覆盖本格默认绑定——
 *     Monaco 内建 goToDeclaration/referencesController 的键位被顶掉）；
 *   · Ctrl+Click／右键菜单／菜单命令＝**照旧**走 B33/B49 的 provider＋registerEditorOpener 链
 *     （⛔ 全接管——那是另一条成熟链；peek 只收键位这一路，照实注）；
 *   · 数据源同一颗：定义＝B25 索引＋lookupDefinition（⛔ 第二套扫盘）；引用＝B49 findReferencesInText
 *     正文全词扫（注释/字符串不吃；上下文三行＝refsWithContext 同颗）；当前文件吃**活 model**
 *     （你盯着的就是这份——快照口径的盘文在定义位可能已是旧文），其余文件吃盘（读不出＝诚实缺席）。
 *   · 锚点＝开仓时 getScrolledVisiblePosition 量一次（**开着不跟滚动**——Esc/跳转即关，照实注）；
 *     跳转＝ideBus requestIdeOpen（openSource/jumpToHit 主人收端——⛔ peek 自己 addPanel/reveal）。
 * 零命中⛔ 开窗＝notice 照实说（VS Code「No definition found」同款诚实）；光标处没词＝静默
 *   （VS Code 同款——合法位置没东西不是失败）。
 * 会话台账＝模块级单例＋订阅（quickInputService 同款形——⛔ React state 第二颗真源）；
 * 脸住 PeekOverlay.tsx（每源码格挂一颗，按 originId 认领——⛔ 这里写 JSX）。
 */
import { t } from '../i18n';
import { bridgeChildrenOf, bridgeReadSource } from '../lib/host/desktop';
import { walkQuickOpenFiles } from './quickOpen';
import { isVerilogPath } from '../../shared/verilogDomain';
import { buildSymbolIndex, ensureSymbolIndex } from './projectSymbols';
import { wordAt, lookupDefinition, refsWithContext, firstRefColumnInLine } from './gotoDefinition';
import { requestIdeOpen } from './ideBus';
import { showNotice } from './notice';

export type PeekKind = 'definition' | 'references';

/** 一条 peek 结果：文件＋行列（1 基）＋上下文三行。 */
export interface PeekResult { path: string; line: number; column: number; before: string; text: string; after: string }

/** 浮层锚点（pane 坐标系 px——开仓时量定，开着不跟滚动〔照实注〕）。 */
export interface PeekAnchor { top: number; left: number }

export interface PeekState {
  phase: 'closed' | 'open';
  kind: PeekKind;
  word: string;
  results: PeekResult[];
  selected: number;
  /** 发起格的 panel id（浮层按这颗认领——别的格⛔ 挂脸）。 */
  originId: string | null;
  anchor: PeekAnchor | null;
}

let state: PeekState = { phase: 'closed', kind: 'definition', word: '', results: [], selected: 0, originId: null, anchor: null };
const listeners = new Set<() => void>();
export function subscribePeek(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export function getPeek(): PeekState { return state; }
function emit(): void { for (const fn of [...listeners]) fn(); }

/** 会话开仓（采集完才有货——零命中⛔ 开窗〔调用方念 notice〕；选中归零）。 */
export function openPeek(kind: PeekKind, word: string, results: PeekResult[], originId: string, anchor: PeekAnchor): void {
  state = { phase: 'open', kind, word, results, selected: 0, originId, anchor };
  emit();
}

export function closePeek(): void {
  if (state.phase === 'closed') return;
  state = { ...state, phase: 'closed' };
  emit();
}
export function selectPeek(index: number): void {
  if (state.phase !== 'open') return;
  const clamped = Math.max(0, Math.min(index, state.results.length - 1));
  if (clamped === state.selected) return;
  state = { ...state, selected: clamped };
  emit();
}
/** ↑/↓ 步进（夹界不环绕——到头照实停）。 */
export function selectPeekDelta(delta: number): void {
  selectPeek(state.selected + delta);
}

/** 跳走选中颗：ideBus 总线（line+column——jumpToHit 主人收端）；跳前关窗。 */
export function jumpSelectedPeek(): void {
  if (state.phase !== 'open' || state.results.length === 0) return;
  const r = state.results[state.selected];
  closePeek();
  requestIdeOpen({ kind: 'src', path: r.path, line: r.line, column: r.column });
}

/** 编辑器侧的最小结构面（⛔ import monaco 类型——node 单测可进）。 */
export interface PeekEditorLike {
  getModel(): { getValue(): string; getLineContent(lineNumber: number): string } | null;
  getPosition(): { lineNumber: number; column: number } | null;
  getScrolledVisiblePosition(position: { lineNumber: number; column: number }): { top: number; left: number; height: number } | null;
}

/** 锚点算子（纯件——壳/编辑器都⛔ 再算）：行下沿＋2px；左界夹 8，右界夹 pane 宽 −588（560 脸宽＋余量）。 */
export function computePeekAnchor(
  sp: { top: number; left: number; height: number } | null,
  host: { offsetTop: number; offsetLeft: number; parentElement: { clientWidth: number } | null } | null,
): PeekAnchor {
  return {
    top: (host?.offsetTop ?? 0) + (sp ? sp.top + sp.height + 2 : 40),
    left: Math.max(8, Math.min(
      (host?.offsetLeft ?? 0) + (sp?.left ?? 20),
      (host?.parentElement?.clientWidth ?? 800) - 588,
    )),
  };
}

/** F12／Shift+F12 的总入口（SourcePanel addCommand 直调）：取词→按族采结果→开窗或照实念。 */
export async function openPeekAtCursor(
  kind: PeekKind, panelId: string, ed: PeekEditorLike, host: HTMLElement | null, currentPath: string,
): Promise<void> {
  const model = ed.getModel();
  const pos = ed.getPosition();
  if (!model || !pos) return;
  let lineText: string;
  try { lineText = model.getLineContent(pos.lineNumber); } catch { return; }
  const w = wordAt(lineText, pos.column);
  if (!w) return;   // 光标处没词＝静默（VS Code 同款——合法位置没东西不是失败）
  const anchor = computePeekAnchor(ed.getScrolledVisiblePosition(pos), host);
  const results = kind === 'definition'
    ? await collectDefinitions(w.word, currentPath, model.getValue())
    : await collectReferences(w.word, currentPath, model.getValue());
  if (results.length === 0) {
    showNotice(
      kind === 'definition' ? t('没有「{word}」的定义。', { word: w.word }) : t('没有「{word}」的引用。', { word: w.word }),
      { severity: 'info' },
    );
    return;
  }
  openPeek(kind, w.word, results, panelId, anchor);
}

/** 定义族：索引命中 → 逐份取上下文（当前文件吃活 model——你盯着的就是这份；其余吃盘，读不到诚实缺席）。 */
async function collectDefinitions(word: string, currentPath: string, currentText: string): Promise<PeekResult[]> {
  const idx = await ensureSymbolIndex(async () => {
    const scan = await walkQuickOpenFiles((p) => bridgeChildrenOf(p), {});
    return buildSymbolIndex(scan.files, async (rel) => (await bridgeReadSource(rel)).content);
  });
  const out: PeekResult[] = [];
  for (const h of lookupDefinition(idx, word)) {
    let text: string;
    try { text = h.path === currentPath ? currentText : (await bridgeReadSource(h.path)).content; }
    catch { continue; }
    const lines = text.split('\n');
    const hitLine = lines[h.line - 1] ?? '';
    out.push({
      path: h.path, line: h.line,
      column: firstRefColumnInLine(hitLine, h.name) ?? 1,
      before: h.line > 1 ? lines[h.line - 2] ?? '' : '',
      text: hitLine,
      after: h.line < lines.length ? lines[h.line] ?? '' : '',
    });
  }
  return out;
}

/** 引用族：当前文件（活 model）在前，其余文件盘文随后（B49 同一条走法——读不出诚实缺席）。 */
async function collectReferences(word: string, currentPath: string, currentText: string): Promise<PeekResult[]> {
  const out: PeekResult[] = refsWithContext(currentText, word).map((r) => ({ path: currentPath, ...r }));
  const scan = await walkQuickOpenFiles((p) => bridgeChildrenOf(p), {});
  for (const rel of scan.files.filter(isVerilogPath)) {
    if (rel === currentPath) continue;
    try {
      for (const r of refsWithContext((await bridgeReadSource(rel)).content, word)) {
        out.push({ path: rel, ...r });
      }
    } catch { /* 诚实缺席（B49 同款） */ }
  }
  return out;
}
