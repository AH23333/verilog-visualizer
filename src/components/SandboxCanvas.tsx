// AI生成
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { serializeGraphCells } from '../lib/sandboxSerialize';
import { ensureDigitalJS } from '../lib/globals';   // R403
import { ctorParams, normalizeGroups } from '../lib/deviceParams';
import { applyWireStyle } from '../lib/wireRouting';
import { setSimInterval, quantizeSimSpeedMs } from '../lib/simClock';
import { flipCell, applyMirror } from '../lib/cellMirror';
import { RebindDialog } from './RebindDialog';
import BusWidthDialog from './BusWidthDialog';
import SandboxSidebar from './SandboxSidebar';
import { fitSandboxSidebar } from './sandboxSidebarFit';
import SandboxToolbar from './SandboxToolbar';
import { buildInnerGraph } from '../lib/subcircuit';
import { circuitJsonToCells } from '../lib/subcircuitView';
import { t } from '../i18n';   // i18n：目录数据显示点（本文件深串 S2 另批渐进迁移）
import { imeComposing } from '../app/keyboardGuards';
import { loadCells } from '../lib/sandboxLoad';
import type { LoadLoss } from '../lib/sandboxLoad';
import { collectClipboardCells, clipCellExtra } from '../lib/sandboxClipboard';   // R11.1：复制粘贴字段保真（白名单与 serializePaper/loadCells 同源）
import SandboxExpandModal from './SandboxExpandModal';
import { sandboxStore, customGateStore, baseName, dirOfName, dirOf, type SandboxFile, type CustomGate } from '../store/sandboxStore';
import {
  saveGateFromCellsToFolder, ensureDefsFromCells, stripBoundInlineJson, migrateLegacy,
  resolveDefCells, savePartFile, renamePartDef, rebindLiveGraph, resolvePartRef,
  setActivePartBindings, setActiveCtxDoc, findPartCycle, getPartFileSource, getBindingAudit, auditRows,
} from '../lib/gateSystem';
import SandboxFileBindingDialog from './SandboxFileBindingDialog';
import { type RenameTarget, type CreateTarget } from './SandboxFileTree';
import { settingsStore, type SandboxSettings } from '../store/settingsStore';
import { exportSvg, exportSvgString } from '../utils/sandboxExport';
import { getHost, hostId } from '../lib/host/host';
import { getVsCodeApiOrNull } from '../lib/host/vscodeHost';
import {
  parseCanvasPush, canvasPushReply, SIM_SNAPSHOT, SIM_SET_INPUTS, SIM_READ_WAVE,
  type ParsedCanvasPush, type CanvasAck,
} from '../canvas/canvasCommands';
import { generateVerilog } from '../utils/sandboxVerilog';
// ⑫（R466）：isCanvasFindKey＝Ctrl+F 分流判定件（partSearch.ts 主人，⛔ 在组件里再写 if）；
//  partSearchRegistry 全局单例不再进这颗文件（本格自管源——覆盖制串台的注册端摘除）。
import { collectPartHits, isCanvasFindKey, type PartSearchSource } from '../lib/partSearch';
import ContextMenu, { type ContextMenuItem } from './ContextMenu';
import WaveformPanel from './WaveformPanel';
import { MemoryViewModal } from './MemoryViewModal';
import { zoomPaperAtClient } from '../lib/paperZoom';
import { DffPortsModal } from './DffPortsModal';
import { FsmTableModal } from './FsmTableModal';
import { MemPortsModal } from './MemPortsModal';
import IOPanel from './IOPanel';
import { showInput, showConfirm, showPick } from '../app/quickInput/quickInputService';
import { showNotice, type NoticeOptions } from '../app/notice';   // 批次⑤收编：浮动提示唯一实现（⛔ 第二套 toast）
import { onCanvasCmd, requestIdeOpen } from '../app/ideBus';   // backlog §2 尾巴：「审计部件绑定」命令的接收缝（bindings.audit→ideBus 广播→本组件臂）；① 总览清单的点跳回路（requestIdeOpen）
import PartSearchDialog from './PartSearchDialog';
import { errorText } from '../app/errorText';
import ExprGenDialog from './ExprGenDialog';
import {
  ANNOTATION_TYPE, NOTE_DEFAULT_W, NOTE_DEFAULT_H, noteMetrics,
  registerAnnotation, makeAnnotationCell, isAnnotation, ANNOTATION_CSS, fitAnnotationToText,
} from '../lib/annotationCell';

// 卷三十一：器件目录/引擎辅助域切换为 sandboxCatalog 单一来源（R122 抽出后未接线的双份副本正式合并，
// 34 个共享符号经逐字节对拍零漂移后删除本地拷贝——见 docs/PROJECT_DEEP_REVIEW 卷三十一）。
import {
  V_SB_NAME, IO_TYPES, PORT_TYPES,
  ARITH_TYPES, MUX_TYPES, SPARSE_MUX_TYPES, sparseSelBits, COMPARE_TYPES, SHIFT_TYPES,
  EXTEND_TYPES, REDUCE_TYPES, NATIVE_SIZE_TYPES, arithBits, collectPortDots,
  nearestPortDot, memPortRows, CN_NAME, PALETTE, SANDBOX_EXAMPLES, type PaletteItem,
  resetIoOutput, restoreMemoryData, flushStaleQueue, seedGateOutputs, serializePaper,
} from '../lib/sandboxCatalog';
import { type DrcIssue, runCanvasDrc, validateConnectionEnds } from '../lib/sandboxDrc';
import { buildCellMenuItems } from '../lib/sandboxCellMenu';
import { getWaveChannels, getWaveSample } from '../lib/sandboxWaveBridge';
import { stepOnceOn } from '../lib/simStepOnce';   // R630：与编译画布同一颗单步正芯
import {
  snapshotSandboxSimulation, setSandboxSimulationInputs, readSandboxSimulationWave,
  type SandboxIOHost, type SandboxSimObservation, type SandboxSimObservationHost,
} from '../sandbox/sandboxSimObservation';
// 示例插入的 id 批号计数器（模块级可变，故意留在消费方而非 catalog）
let EXAMPLE_SEQ = 0;

/** 宿主回执上行：两壳共用 acquireVsCodeApi().postMessage（桌面壳垫片同一条）；
 *  拿不到通道时静默跳过回执，⛔ 抛异常（浏览器预览 / 无头环境）。 */
function postCanvasAck(reply: CanvasAck): void {
  try { getVsCodeApiOrNull()?.postMessage(reply); } catch { /* 无宿主通道：静默 */ }
}

interface Props {
  theme: 'dark' | 'light';
  /** UI-33/34：本格是否活动（undefined＝独立页/闸壳，照旧生效）。 */
  paneActive?: boolean;
  /** 左栏当前视图（由 App 活动栏的 文件 / 模块 / 层次结构 三个按钮驱动） */
  leftPanel?: 'files' | 'modules' | 'hierarchy';
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  /** 退出沙盒、回到 IDE（电路 / 代码）视图 */
  onExitSandbox?: () => void;
  /**
   * .djs 文档编辑器模式（doc.html 入口，片 5）。传了即启用：
   *  · 活动文件用伪 SandboxFile（id 恒 'doc'）承载，画布装载自 initialJson；
   *  · commit（及 Ctrl+S）不再写 sandboxStore，改走 onCommit(全量序列化串)，
   *    DocApp 立即发 `{vvh:'doc',op:'edit'}` 给宿主落盘（X18·20 号档：debounce 已摘）；
   *  · 宿主 revert（重新推送 initialJson）→ 画布按新内容重载；
   *  · 文件管理面整体摘除（文件树/新建/导入/文件夹右键/文件组按钮），
   *    部件库与仿真控制照常；部件解析源是 gateSystem 的 partFileSource（siblings）。
   */
  doc?: {
    name: string; initialJson: string; onCommit(json: string): void;
    /** 宿主每推一次 `revert` 就换一颗数（R169）。为什么不能只看 `initialJson`：
     *  画布自己改过之后 DocApp 的 `doc.content` 还停在 init 那份（commit⛔ 回写 React 状态，
     *  否则每敲一次键盘都触发重载＝画布被自己的输入重置），于是"写失败 ⇒ 回磁盘真值"那一形里
     *  `initialJson` 常常与状态里那颗**逐字相等** ⇒ effect⛔ 跑，屏幕留着没存进去的那版。 */
    revertToken?: number;
    /**
     * doc 模式「部件绑定」确认后逐条回调「celltype → 部件文件名」。DocApp 暂存会话
     * Map（makePartSource 优先排头）并经 host.setDocBindings 落盘持久化（.verilogviz.json）。
     */
    onBind?(celltype: string, partName: string): void;
    /**
     * 落盘绑定关系（B3）：宿主 init 后从 .verilogviz.json 读回的初值——伪 activeFile
     * 的 partBindings 初始值，「部件绑定」对话框重开时回显的就是它。
     */
    initialBindings?: Record<string, string>;
    /**
     * R146 绑定完整性：doc 模式顶部提示条「把全部自动同名解析录入配置」按钮回调——
     * 交出的 hits 是**画布实解真相**（gateSystem autoHits：宿主名/实例名/命中文件根相对），
     * DocApp 转成宿主消息写进该文档目录层的 .verilogviz.json。
     */
    onFixBindings?(hits: Array<{ ctx: string; name: string; file: string }>): void;
  };
  /** R160（问题S）：部件源换代计数——DocApp 收到宿主 siblings/bindingsChanged 时 bump，
   *  画布据此重取 gates 清单（新建/删除/改名 .djs 后⛔ 再要求重开页）。 */
  gatesEpoch?: number;
}

/**
 * Restore a serialized graph into a paper. `id` MUST be passed at construction time:
 * mutating `cell.set('id', …)` afterwards leaves the already-rendered view carrying the
 * OLD `model-id`, which silently breaks findView() and hit-testing.
 */
// loadCells 已抽至 src/lib/sandboxLoad.ts（R35）：文件装载 / 示例插入 /
// 粘贴复制电路三个消费方共用一条实现，并支持 id 重映射与位置偏移。

const SB_IN_TYPES = ['Input', 'Button', 'Clock', 'NumEntry', 'NumInput', 'Constant'];
const SB_OUT_TYPES = ['Lamp', 'Display7', 'NumDisplay', 'Output', 'Led', 'SevenSegment'];

function SandboxCanvas({ theme, leftPanel = 'files', sidebarCollapsed = false, onToggleSidebar, onExitSandbox, doc, gatesEpoch, paneActive }: Props) {
  const circuitRef = useRef<any>(null);
  // R403／I1 真根治：app.html 不带 digitaljs，本组件 build-paper effect 裸读 window.digitaljs 必崩
  //（R401 只修了 Canvas.tsx——DocApp 开格走的是本组件，取证版诊断实锤漏网）。同款门闸：就绪才建纸，注入完自动重跑。
  const [engineReady, setEngineReady] = useState(() => typeof (window as any).digitaljs?.Circuit === 'function');
  // R667pe：引擎脚本注入失败（离线/CDN 404）旧形只 console.error——画布永远空白、没有一句话也没有重试口。
  // 与 Canvas.tsx 的「文档只读」脸同族：必须把失败和重试摆在用户眼前。
  const [engineError, setEngineError] = useState<string | null>(null);
  const aliveRef = useRef(true);
  // React StrictMode 开发期会「挂载→卸载→再挂载」同一颗 ref：只在 cleanup 里置 false，
  // 第二次挂载就永远读不到 true，ensureDigitalJS 已 resolve 的回调被吞，engineReady
  // 永远等不到——画布只剩网格。挂载时显式复位，生产单次挂载行为不变。
  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);
  const loadEngine = useCallback((): void => {
    ensureDigitalJS().then(
      () => { if (aliveRef.current) { setEngineReady(true); setEngineError(null); } },
      (e) => {
        if (!aliveRef.current) return;
        setEngineError(errorText(e, 160));
        console.error('[vv-sandbox] 渲染引擎加载失败——画布暂不建纸，切档/重载可重试');
      },
    );
  }, []);
  useEffect(() => { if (!engineReady) loadEngine(); }, [engineReady, loadEngine]);
  const retryEngine = (): void => { setEngineError(null); loadEngine(); };
  const paperRef = useRef<any>(null);
  const selectionRef = useRef<Set<string>>(new Set());
  const setSelectionRef = useRef<(ids: string[]) => void>(() => {});
  const scheduleDrcRef = useRef<() => void>(() => {});
  const runDrcRef = useRef<() => DrcIssue[]>(() => []);
  const commitRef = useRef<() => void>(() => {});
  const clipboardRef = useRef<{ cells: any[]; links: any[] } | null>(null);
  const historyRef = useRef<{ stack: string[]; idx: number }>({ stack: [], idx: -1 });
  const wireCountRef = useRef(0);
  const [files, setFiles] = useState<SandboxFile[]>([]);
  const [activeFile, setActiveFile] = useState<SandboxFile | null>(null);
  const [resetNonce, setResetNonce] = useState(0);
  // R475（仿真卡死止血）：本图器件数现读＋start 统一走钳制臂（digitaljs 每 tick 全图求值，
  // 器件一多 interval 比单步还短＝连播饿死渲染；下限表住 simClock.clampSimIntervalForSize）。
  const simDevCount = (): number => {
    try { return (paperRef.current?.model.getCells() ?? []).filter((cell: unknown) => !(cell as { isLink?: () => boolean }).isLink?.()).length; } catch { return 0; }
  };
  // R667ut：画布 region 的名字只说「画布」——多文件/文档面里读屏进区不知道是哪张图。带上当前文件名。
  const canvasRegionLabel = (): string => {
    const name = doc?.name || activeFile?.name;
    return name ? t('画布：{name}', { name }) : t('画布');
  };
  const startSimClampedRef = useRef<(c: { start: () => void } | null | undefined) => void>(() => {});
  startSimClampedRef.current = (c: { start: () => void } | null | undefined): void => {
    if (!c) return;
    try { setSimInterval(c as never, settingsStore.getSandboxSettings().simSpeedMs, true, simDevCount()); } catch { try { c.start(); } catch { /* 引擎状态不允许 */ } }
  };
  // 身份恒定、每次调用读当下闭包：下游 useCallback/effect 可以放心把它写进依赖，
  // ⛔ 因设置/器件数变化就整批重挂（R667ov）。
  const startSimClamped = useCallback((c: { start: () => void } | null | undefined): void => startSimClampedRef.current(c), []);
  const [running, setRunning] = useState(true);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const pendingResetJsonRef = useRef<string | null>(null);
  const runningRef = useRef(true);
  const [, forceUpdate] = useState(0);
  // ── .djs 文档编辑器模式（doc 存在即启用）──
  // 活动文件 = 伪 SandboxFile（id 恒 'doc'）：画布重建 effect、scope、绑定解析全部
  // 照常吃 activeFile，只把「落盘」一处换成 doc.onCommit。宿主 revert 重推 initialJson
  // 时 bump resetNonce 让画布按新内容重载（编辑→立即 edit 推送在 DocApp，X18）。
  const docRef = useRef(doc);
  docRef.current = doc;
  const docMode = !!doc;
  const [docEmptyGuideHiddenFor, setDocEmptyGuideHiddenFor] = useState<string | null>(null);
  const firstDocLoadRef = useRef(true);
  useEffect(() => {
    if (!doc) { firstDocLoadRef.current = true; return; }
    setActiveFile({
      id: 'doc', name: doc.name, graphJson: doc.initialJson, updatedAt: 0,
      partBindings: doc.initialBindings ? { ...doc.initialBindings } : undefined,
    });
    if (firstDocLoadRef.current) { firstDocLoadRef.current = false; return; }
    // revert（宿主重推磁盘内容 + 新 siblings）：画布按新内容重载，部件库同步重列
    // （init effect 依赖是稳定回调不会自己重跑；DocApp 已先挂好新 partFileSource）
    setResetNonce((n) => n + 1);
    refreshGates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.name, doc?.initialJson, doc?.revertToken]);
  // M6 绑定通道（doc 模式）：initialBindings 变（init 载入/bindingsChanged 重读/写全回执）
  // 只刷伪 activeFile.partBindings——喂 setActivePartBindings 的 effect（deps 含 partBindings）随之更新。
  // ⛔ 走上面内容通道：那会 setResetNonce 把没动过的画布重置掉（吞选择/缩放）。
  const docInitialBindings = doc?.initialBindings;
  useEffect(() => {
    if (!docInitialBindings) return;
    setActiveFile((prev: any) => (prev?.id === 'doc'
      ? { ...prev, partBindings: { ...docInitialBindings } }
      : prev));
  }, [docInitialBindings]);
  // 文档模式的左栏恒为「部件」：文件树/文件管理面整体摘除（本组件里仅此一处分流）
  const panel = docMode ? 'modules' : leftPanel;
  const [gates, setGates] = useState<CustomGate[]>([]);
  // gates 的镜像 ref：菜单/面板回调读它，避免 gates 进 useCallback 依赖。
  // 为什么不能直接依赖 gates：customGateStore.list() 每次返回新数组，refreshGates()
  // （R37 起插入示例 / 粘贴时都会调用）会让吃它的回调身份翻新——原先经 openBlankMenu
  // 的 deps 直通画布重建 effect（刚插入的器件被旧档 graphJson 整体冲掉，r27 回归根因）。
  // R517（C1）起 openBlankMenu 改「ref 持本次渲染闭包」（openBlankMenuRef），该直通
  // 链已断；部件面板等其余读点仍靠 gatesRef 吃最新清单。
  const gatesRef = useRef<CustomGate[]>([]);
  gatesRef.current = gates;
  // activeFile 的镜像 ref：commit 落盘要拿当前文件 id，但不能把它进依赖
  // （否则每次切文件都换 commit 身份 → 画布重建 effect 重跑）。
  const activeFileRef = useRef<SandboxFile | null>(null);
  activeFileRef.current = activeFile;
  // 当前画布文件所在文件夹 = 部件绑定的优先作用域（R39 文件夹组织）
  const scope = useMemo(() => {
    const n = activeFile?.name || '';
    const i = n.indexOf('/');
    return i >= 0 ? n.slice(0, i) : '';
  }, [activeFile?.name]);
  const scopeRef = useRef<string>('');
  scopeRef.current = scope;
  // R100 文件级绑定：活动文件的 partBindings 喂给 gateSystem（解析最高优先），
  // 切换文件即刷新 —— 与编译模式 moduleBindings 随文件走同语义。
  // R145：活动文档名同步进 gateSystem——表里 `main.djs::adder` 这类前缀键（多层电路精控，
  // 手编专属）在顶层展开时按它命中；往里一层由递归逐层换宿主上下文。
  useEffect(() => {
    setActivePartBindings(activeFile?.partBindings);
    setActiveCtxDoc(activeFile?.name);
  }, [activeFile?.id, activeFile?.partBindings, activeFile?.name]);
  // R100 文件级「绑定...」对话框（侧栏文件右键，与编译模式一致）
  const [fileBindingId, setFileBindingId] = useState<string | null>(null);
  const [savingGate, setSavingGate] = useState(false);
  // R117 布尔表达式→电路图（借鉴 OpenCircuits ExprToCircuitPopup）
  const [exprGenOpen, setExprGenOpen] = useState(false);
  const [gateName, setGateName] = useState('');
  const [gateError, setGateError] = useState<string | null>(null);
  const [deleteGateId, setDeleteGateId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: ContextMenuItem[]; menuId?: string } | null>(null);
  // R667wk：Esc 分层——菜单开着先只收菜单，别把选中一起清掉（VS Code 同款）。
  const menuOpenRef = useRef(false);
  menuOpenRef.current = menu !== null;
  // 批次⑤收编（用户裁决：一致性 > API 最小）：第二套浮动提示（data-sandbox-toast）退役——
  // 纯文本臂走 showToast→noticeService（2800ms 自退逐字保留，60+ 调用点零改动）；
  // R213 的 sticky/action 语义由 showNotice({sticky, action}) 原样承接（实现住服务层）。
  const [drc, setDrc] = useState<DrcIssue[]>([]);
  const [settings, setSettings] = useState<SandboxSettings>(() => settingsStore.getSandboxSettings());
  const [innerCell, setInnerCell] = useState<any>(null);
  /** Ctrl+F 部件搜索。⑫（R466 用户验收）：**本格自管**——源就挂在 partSourceRef，弹窗就近吃
   *  本格 paper；⛔ 再读 `partSearchRegistry` 全局单例（最后注册者赢：沙盒与编译画布并存时互相
   *  顶掉＝「.djs 关了搜索框，.v 里弹出搜索框」那族串台的注册制一半；门控另一半见 onKey 的
   *  isCanvasFindKey）。画布卸载时清 ref（identity 纪律同 unregister——不许留指向已销毁 paper 的句柄）。 */
  const [partSearchOpen, setPartSearchOpen] = useState(false);
  const partSourceRef = useRef<PartSearchSource | null>(null);
  // ⑫（R466）：本格 pane 门控代理（isCanvasFindKey 的 paneActive 就近版）。dockview 的 api.isActive
  //  到不了这层（DocApp 是中转，⛔ 为一颗键位改它的形）——用「最后一次指针/焦点落点在不在这颗
  //  沙盒根」作代理：落在本格＝true，点去别格/树/编辑器＝false。初值 true＝扩展壳 webview 单文档
  //  （窗内只有画布＝旧行为照旧，等价 isCanvasFindKey 的 undefined 档）。大 effect 里挂探针。
  const paneHereRef = useRef(true);
  // UI-33：paneActive 的现读镜像（大 effect ⛔ 因 prop 翻面重建整张画布）。
  const paneActiveRef = useRef(paneActive);
  paneActiveRef.current = paneActive;
  // 最后落点是 dockview tab：点本格 tab 时 paneRootRef 不包含它（paneHere=false），但本格已是活动格，
  // 快捷键应生效；点别格 tab 时 paneActive=false 会先被拦。两者合起来才不会把「点 tab」误判成后台。
  const paneTabRef = useRef(false);
  /** ⑫ 探针的落点判定根＝本组件渲染根（沙盒侧栏+工具条+画布整块），挂最外层 div。 */
  const paneRootRef = useRef<HTMLDivElement | null>(null);
  // 注释编辑态（用户裁决 2026-10-10）：双击空白创建并立即输入；双击已有注释二次编辑。
  // isNew 标记决定「提交时内容为空 → 直接删除便签」，避免留下空壳垃圾。
  const [noteEdit, setNoteEdit] = useState<{ id: string; isNew: boolean } | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  // ⑨（R466 用户验收「编辑注释时拖动界面出现两个文本框」）：编辑槽/草稿的**同步镜像**。
  //  编辑 overlay 是按当帧 getBoundingClientRect 落位的 HTML textarea，拖画布（右键平移/拖器件/
  //  滚轮）走 joint 的 translate/scale——不触发 React 渲染也不迁焦点（pan 的 mousedown 被
  //  preventDefault＝textarea 的 blur 压根不响）→ 便签跟着画布走、编辑框钉在原地＝「两个文本框」。
  //  正解＝拖动一开始就收编辑态（大 effect 的 onPanMove/onWheel/拖器件 onMove 调 commitNoteRef），
  //  那些闭包读不到每拍变的 state——ref 镜像让判定零陈旧。
  const noteEditRef = useRef<{ id: string; isNew: boolean } | null>(null);
  const noteDraftRef = useRef('');
  noteDraftRef.current = noteDraft;
  // 部件循环依赖（套娃/互嵌）常驻警告路径（用户报障 2026-10-11：环要看得见）
  const [cycleWarn, setCycleWarn] = useState<string[] | null>(null);
  /** 进入注释编辑态：载入现有文字（正向编辑——cell 的 angle/mirror 不动，提交后原样保持）。
   *  ⑨ 同一时间只有一个编辑实例＝noteEdit 单槽（再进＝顶掉旧槽），ref 镜像同步置位。 */
  const startNoteEdit = useCallback((cell: any, isNew: boolean) => {
    try { setNoteDraft(String(cell?.get?.('label') ?? cell?.attr?.('label/text') ?? '')); } catch { setNoteDraft(''); }
    const slot = { id: String(cell.id), isNew };
    noteEditRef.current = slot;
    setNoteEdit(slot);
  }, []);
  const startNoteEditRef = useRef(startNoteEdit);
  startNoteEditRef.current = startNoteEdit;
  /** 提交：写回文字；新建且留空 → 直接移除（不留空壳）。
   *  ⑨ 同步闸＝ref 先清零再动 state：同拍里「拖动关」与浏览器补发的 blur 两条路都到
   *  （blur 的默认动作落在 React 批 flush 之前）也只提交一次——⛔ 双 commit 双入撤销栈。 */
  const commitNote = useCallback(() => {
    const cur = noteEditRef.current;
    if (!cur) return;
    noteEditRef.current = null;
    setNoteEdit(null);
    const paper = paperRef.current;
    if (!paper) return;
    const cell = paper.model.getCell(cur.id);
    if (!cell) return;
    const text = noteDraftRef.current;
    if (!text.trim()) {
      if (cur.isNew) { try { cell.remove(); } catch { /* ignore */ } }
      else { try { cell.set('label', ''); } catch { /* ignore */ } }
      commitRef.current?.();
      return;
    }
    // ⚠ 文字写 **label prop**（主人）；Gate 的 bindAttrToProp 会把它同步到
    //   attrs.label/text。直接写 attr 的话 prop 留旧值 ⇒ 序列化（label prop）
    //   与存盘重开全是旧字（r121 诊断探针3 定案）。
    try { cell.set('label', text); } catch { /* ignore */ }
    // 提交后把盒子贴住文字（用户报"边框比文字宽、上下都有空隙"＝新建的 180×76 停在原地）；
    // 手动拉过的注释不贴（noteUserSized），否则会把用户拉好的尺寸吃掉。
    try { fitAnnotationToText(cell); } catch { /* ignore */ }
    commitRef.current?.();
  }, []);
  const commitNoteRef = useRef(commitNote);
  commitNoteRef.current = commitNote;
  // R667vn：便签编辑框 Esc/Ctrl+S 提交后整颗卸载，焦点掉回 body——键盘用户回不到画布。
  // 提交后把焦点还给画布区域（region 补 tabIndex=-1），失焦提交不抢焦点。
  const commitNoteAndStay = useCallback(() => {
    commitNote();
    queueMicrotask(() => paneRootRef.current?.focus());
  }, [commitNote]);
  // 层次结构面板里展开的自定义门 id
  const [expandedSubs, setExpandedSubs] = useState<Set<string>>(new Set());
  // 起线函数缓存：空白处靠近端口按下时也要能起线（见 blank:pointerdown 处理）
  const wireDragStarterRef = useRef<((cell: any, port: string, evt: any) => void) | null>(null);
  // 总线转换器「位宽方案」对话框：{ cellId, type: 'BusGroup' | 'BusUngroup' }
  const [busDlg, setBusDlg] = useState<{ cellId: string; type: string } | null>(null);
  const [busTotal, setBusTotal] = useState(8);
  const [busGroupW, setBusGroupW] = useState(1);
  // 状态机转移表编辑窗：记住正在编辑的器件 id（弹窗按 cellId 现取 cell）
  const [fsmDlg, setFsmDlg] = useState<string | null>(null);
  // 子电路实例的「绑定...」对话框（与编译模式 BindingDialog 同款样式）：存 cellId＋当前 celltype
  const [rebindDlg, setRebindDlg] = useState<{ cellId: string; cur: string } | null>(null);
  // 存储器端口配置窗：存 cellId（弹窗按 id 现取 cell，避免拿着被重建掉的旧引用）
  const [memPortsDlg, setMemPortsDlg] = useState<string | null>(null);
  // 寄存器端口／极性配置窗：同样只存 cellId
  const [dffPortsDlg, setDffPortsDlg] = useState<string | null>(null);

  const refreshList = useCallback(() => setFiles(sandboxStore.list()), []);
  /**
   * 可放置部件清单 = **沙盒文件系统里 role:'part' 的 .djs 文件**，每次现算。
   *
   * 之前读的是遗留的 customGateStore（另一份独立存档）：R39 把部件迁进文件
   * 系统之后，删掉部件文件并不会让那份存档里的条目消失，于是右键「自定义部件」
   * 里还挂着它，点了又放不出来（resolveDefCells 找不到定义）。遗留条目只保留
   * 「没有对应部件文件」的那几个名字，作为旧档兜底。
   */
  const refreshGates = useCallback(() => {
    const strip = (n: string) => n.replace(/\.(djs|gate|json)$/i, '');
    // 文档模式：部件真源是宿主推送的 siblings（gateSystem.partFileSource），本地旧档不掺和
    const files = (docRef.current
      ? (getPartFileSource()?.() ?? [])
      : sandboxStore.list()
    ).filter((f) => f.role === 'part' && /\.(djs|gate|json)$/i.test(f.name));
    const parts: CustomGate[] = files.map((f) => ({ id: f.id, name: strip(baseName(f.name)), folder: dirOf(f) }));
    const seen = new Set(parts.map((p) => p.name));
    let legacy: CustomGate[] = [];
    if (!docRef.current) {
      try { legacy = customGateStore.list().filter((g) => !seen.has(g.name)); } catch { /* 旧档读不动就算了 */ }
    }
    setGates([...parts, ...legacy]);
  }, []);
  const showToast = useCallback((msg: string, opts?: NoticeOptions) => { showNotice(msg, { timeoutMs: 2800, ...opts }); }, []);   // 批次⑤：唯一实现＝noticeService（2.8s 自退逐字保留）；批次⑩：opts 透传＝action/sticky 漏斗开闸
  // 显式「运行 DRC」：真跑一次规则检查并上屏回执；执行计数只在此手动入口 +1（自动防抖⛔ 计入）。
  const handleRunDrc = useCallback(() => {
    const issues = runDrcRef.current();
    (window as any).__sandboxDrcRuns = Number((window as any).__sandboxDrcRuns ?? 0) + 1;
    showToast(issues.length === 0
      ? t('DRC 检查完成：未发现问题')
      : `${t('DRC 检查完成：发现')} ${issues.length} ${t('个问题')}`);
  }, [showToast]);
  // backlog §2 尾巴：桌面壳「审计部件绑定」命令的画布接收臂（bindings.audit→ideBus 广播→这里）。
  // 审计口径＝R146 横幅同款：现画布 cells＋当下绑定表实时审（doc 模式直吃 doc.initialBindings——
  // ⛔ 走 effect 喂的模块快照，那条链落后两拍）。⛔ 无声：0 颗＝正面确认上屏，N 颗＝warn sticky，
  // doc 模式另挂「写全配置」钮（与横幅 action 同源＝doc.onFixBindings）。
  useEffect(() => {
    const off = onCanvasCmd((cmd) => {
      if (cmd !== 'auditBindings') return;
      const cells = (paperRef.current?.model.getCells() ?? []).map((c: any) => ({ type: c.get('type'), celltype: c.get('celltype') }));
      const hits = getBindingAudit(cells, docRef.current?.initialBindings ?? undefined);
      // U2/F11：两桶分报——auto＝同名兜底未录（可一键写全）／hard＝连部件都没找到（⛔ 写全按钮
      //  对它无意义：没部件可写，写了也是错绑。指路＝造部件或改 celltype）。
      const autoHits = hits.filter((h) => h.file !== '');
      const hardHits = hits.filter((h) => h.file === '');
      if (!hits.length) { showToast(t('部件绑定审计：当前画布没有靠同名兜底、未录入配置的实例。'), { timeoutMs: 3500 }); return; }
      const d = docRef.current;
      if (autoHits.length) {
        showToast(t('部件绑定审计：{count} 个子部件实例靠同名兜底、未录入配置。', { count: autoHits.length }),
          { severity: 'warn', sticky: true, action: d?.onFixBindings ? { label: t('写全配置'), run: () => { d.onFixBindings?.(autoHits); } } : undefined });
      }
      if (hardHits.length) {
        showToast(t('部件绑定审计：{count} 个子部件实例找不到对应部件（同名部件不存在、也没录入绑定）——请先造部件档或改正实例类型。', { count: hardHits.length }),
          { severity: 'error', sticky: true });
      }
      // ① 总览欠账：审计此前只报数——「列出哪些绑定、点得进对应电路」才叫总览。
      // 行＝「实例名（celltype）→ 解析落点」，副题＝所在层 ctx；点行跳那颗部件档
      // （.djs＝电路格、.gate＝源码格——与快开同一路由判据）。
      // 行账走 auditRows：同层同名多实例＝同一条绑定账（⛔ 重复行还把 pick id 撞重）；
      // 实例级计数留在 toast——两本账不并。
      void showPick({
        title: t('部件绑定审计：{count} 个实例靠同名兜底——点行打开对应部件档', { count: hits.length }),
        placeHolder: t('实例名（celltype）→ 解析落点档；副题是它所在的层'),
        matchOn: 'labelDescription',
        items: auditRows(hits).map((h) => ({ id: `${h.ctx}::${h.name}`, label: `${h.name} → ${h.file}`, description: h.ctx, file: h.file })),
      }).then((pick) => {
        if (!pick) return;
        const f = pick.file;
        if (/\.djs$/i.test(f)) requestIdeOpen({ kind: 'doc', path: f, name: f });
        else requestIdeOpen({ kind: 'src', path: f, name: f });
      });
    });
    return off;
  }, [showToast]);
  /**
   * M4 用部件即自动写配置：把「绑定名（celltype）→ 部件文件」记进**当前电路**的显式绑定。
   * 放置自定义部件成功后调用——本次解析结果当场显式化，日后同名部件漂移也不会换实现
   * （resolvePartRef 显式绑定最高优先）。沙盒模式写 `file.partBindings`（localStorage），
   * 文档模式写伪 activeFile.partBindings 并经 doc.onBind 落到 `.verilogviz.json`。
   * 已录同一文件则跳过，避免无意义 churn；`setActiveFile` 只改 partBindings（同 id），
   * 画布装载 effect 依赖 id 不重跑，绑定喂给 gateSystem 的 effect 会即时刷新解析。
   */
  const recordPartBinding = useCallback((name: string, fileId: string) => {
    if (!name || !fileId) return;
    if (docRef.current) {
      const src = getPartFileSource()?.() ?? [];
      const partName = src.find((f) => f.id === fileId)?.name || fileId;
      setActiveFile((prev) => {
        if (!prev) return prev;
        if (prev.partBindings?.[name] === fileId) return prev;
        return { ...prev, partBindings: { ...(prev.partBindings || {}), [name]: fileId } };
      });
      try { docRef.current.onBind?.(name, partName); } catch { /* best effort */ }
      return;
    }
    const cur = activeFileRef.current;
    if (!cur || cur.kind === 'gate') return;
    const fresh = sandboxStore.get(cur.id) ?? cur;
    if (fresh.partBindings?.[name] === fileId) return;
    const merged = { ...(fresh.partBindings || {}), [name]: fileId };
    sandboxStore.setPartBindings(cur.id, merged);
    if (activeFileRef.current?.id === cur.id) {
      setActiveFile((prev) => (prev && prev.id === cur.id ? { ...prev, partBindings: merged } : prev));
    }
  }, []);

  // ---- 文件管理（与 IDE 文件系统对齐）：多选 / 剪贴板 / 重命名 / 新建 / 文件夹 ----
  const [folders, setFolders] = useState<string[]>([]);
  const [fileSelIds, setFileSelIds] = useState<Set<string>>(new Set());
  const [fileClipboard, setFileClipboard] = useState<{ ids: string[]; cut: boolean } | null>(null);
  // R101：文件系统的「重命名 / 新建 / 删除确认」一律走**弹窗**，照抄编译模式
  // 批次B：弹窗实现上收 QuickInput 服务层（showInput/showConfirm）——本组件不再自持对话框
  //   state，askFs/askFsConfirm 降为薄封装（保留旧签名，调用点⛔ 动）。anchor＝title，
  //   渲染成 data-fs-dialog（沙盒 Playwright 闸门 _ui.cjs 按它定位弹窗）。
  const askFs = useCallback((o: {
    title: string; label?: string; defaultValue?: string; placeholder?: string;
    confirmLabel?: string; validate?: (v: string) => string | null;
  }) => showInput({
    title: o.title, prompt: o.label, value: o.defaultValue, placeHolder: o.placeholder,
    confirmLabel: o.confirmLabel, validate: o.validate, anchor: o.title,
  }).then((v) => v ?? null), []);
  const askFsConfirm = useCallback((o: {
    title: string; message: string; detail?: string; confirmLabel?: string; danger?: boolean;
  }) => showConfirm({
    title: o.title, message: o.message, detail: o.detail, confirmLabel: o.confirmLabel, danger: o.danger,
  }), []);
  const importInputRef = useRef<HTMLInputElement>(null);
  const refreshFolders = useCallback(() => setFolders(sandboxStore.getFolders()), []);

  // R101：输入 / 输出面板（与编译模式**同一颗 IOPanel 组件**——输入可点切换，输出只读）
  const [ioOpen, setIoOpen] = useState(false);
  /**
   * 读器件当前值。⚠ R102 关键修正：**Lamp / 数码管 / 数值显示是「接收型」器件**——它们的值
   * 来自输入端 `inputSignals.in`（连线驱动），`outputSignals` 是空的。之前一律读
   * outputSignals ⇒ 输出段永远显示 x（用户说的"无法实时显示输出"）。
   * 输入器件（Input/Button/Clock）反过来只有 outputSignals。
   */
  const sbReadVal = (c: any, isOutput = false): string => {
    const clean = (v: any) => (v == null ? null : String(v).replace(/^Vector3vl\s+/, ''));
    if (isOutput) {
      try {
        const inSigs = c.get('inputSignals');
        const iv = inSigs ? (inSigs.in ?? Object.values(inSigs)[0]) : null;
        const s = clean(iv);
        if (s) return s;
      } catch { /* 落到 outputSignals */ }
    }
    try {
      const sigs = c.get('outputSignals');
      const v = sigs ? (sigs.out ?? Object.values(sigs)[0]) : null;
      return clean(v) ?? 'x';
    } catch { return 'x'; }
  };
  /** 面板行名：有 net/label 用它，否则给「类型#序号」——别把 uuid 甩给用户看 */
  const sbRowLabel = (el: any, t: string, seq: number): string =>
    el.get('label') || el.get('net') || `${t}#${seq}`;
  /** R650：盘上 bits 的唯一归一尺——`Number(x ?? 1)` 只防 null：手编档 bits:"abc"＝NaN 走
   *  `repeat(NaN)`＝静默空串、bits:-3＝RangeError 炸交互臂、bits:1e9＝RangeError（V8 帽）。
   *  截 int＋底 1＋顶 4096（远够真电路，病理值钳进合法域——⛔ 让档面毒值决定 UI 死活）。 */
  const sbBitsInt = (raw: unknown, dflt: number): number => {
    const n = Math.trunc(Number(raw));
    return Number.isFinite(n) ? Math.min(4096, Math.max(1, n)) : dflt;
  };
  /** 归一化向量值字符串：去掉 "Vector3vl " 前缀、补齐位宽、x→0（面板显示与位编辑用） */
  const sbBitStr = (v: any, bits: number): string =>
    String(v ?? '').replace(/^Vector3vl\s+/, '').replace(/[^01]/g, '0').padStart(bits, '0').slice(-bits);
  /** 新建一个位向量：优先 fromBin（按位字符串最稳），退回 fromNumber/make */
  const sbMakeVec = (V: any, bits: number, bitStr: string): any => {
    if (typeof V?.fromBin === 'function') return V.fromBin(bitStr, bits);
    const n = parseInt(bitStr, 2);
    if (typeof V?.fromNumber === 'function') return V.fromNumber(isNaN(n) ? 0 : n, bits);
    if (typeof V?.make === 'function') return V.make(bits, isNaN(n) ? 0 : n);
    return null;
  };
  /**
   * R578：把「一位」或「多位位串」写进现有输入器件的 outputSignals——唯一写入口。
   * 单字符（'0'/'1'）＝整条逐位复制（沿用老 setInput 语义：多位输入给 1＝全 1，⛔ 改行为）；
   * 多位位串按位宽归一（`sbBitStr` 补/截，x→0）。setInput 与 setInputVector 都走这里，
   * ⛔ 第二份写值实现。报错串沿用原形（`Unknown sandbox input pin` / `Unable to set sandbox input`）。
   */
  const sbWriteInputVec = (id: string, value: string): void => {
    const p = paperRef.current;
    const c = p?.model.getCell(id);
    if (!c || !SB_IN_TYPES.includes(String(c.get('type')))) {
      throw new Error(`Unknown sandbox input pin "${id}"`);
    }
    try {
      const sigs = c.get('outputSignals') || {};
      const v = sigs.out ?? Object.values(sigs)[0];
      const V = (v as any)?.constructor;
      if (!V) throw new Error('input has no output signal');
      const bits = sbBitsInt((v as any)?.bits ?? c.get('bits'), 1);
      const bitStr = value.length === 1 ? value.repeat(bits) : sbBitStr(value, bits);
      const nv = sbMakeVec(V, bits, bitStr);
      if (!nv) throw new Error('input vector cannot be written');
      c.set('outputSignals', { ...sigs, out: nv });
    } catch (e) {
      throw new Error(`Unable to set sandbox input "${id}": ${String((e as Error)?.message || e)}`, { cause: e });
    }
  };
  const sbWriteInputVecRef = useRef(sbWriteInputVec);
  sbWriteInputVecRef.current = sbWriteInputVec;
  const ioHost = useMemo<SandboxIOHost>(() => ({
    listInputs: () => {      const p = paperRef.current;
      if (!p) return [];
      const out: { id: string; label: string; type: string; value: string; bits: number }[] = [];
      try {
        for (const el of p.model.getElements()) {
          const t = String(el.get('type'));
          if (!SB_IN_TYPES.includes(t)) continue;
          out.push({
            id: String(el.get('id')),
            label: el.get('label') || el.get('net') || String(el.get('id')),
            type: t, value: sbReadVal(el),
            bits: Number(el.get('bits') || 1),
          });
        }
      } catch { /* ignore */ }
      return out;
    },
    listOutputs: () => {
      const p = paperRef.current;
      if (!p) return [];
      const out: { id: string; label: string; type: string; value: string; bits: number }[] = [];
      try {
        let seq = 0;
        for (const el of p.model.getElements()) {
          const t = String(el.get('type'));
          if (!SB_OUT_TYPES.includes(t)) continue;
          seq++;
          out.push({
            id: String(el.get('id')),
            label: sbRowLabel(el, t, seq),
            type: t, value: sbReadVal(el, true),
            bits: Number(el.get('bits') || 1),
          });
        }
      } catch { /* ignore */ }
      return out;
    },
    /** 精确写 0/1；只改现有器件的 outputSignals，传播由观察适配层统一驱动一次。 */
    setInput: (id: string, value: 0 | 1) => sbWriteInputVecRef.current(id, String(value)),
    /** R578：多位输入（`bits > 1`，如 NumEntry 的 4 位端口）整条写位串——用户能在面板里输入的数值，
     *  agent 那一发⛔ 只能给 0/1。归一与写值与 setInput 同芯（`sbWriteInputVec`）。 */
    setInputVector: (id: string, vector: string) => sbWriteInputVecRef.current(id, vector),
    /**
     * 整条切换 0↔全1。⚠ R102 修 bug：老实现用 `String(v) === '1'` 判"当前是不是 1"，
     * 多位向量（如 "1010"）永远不等于 '1' ⇒ 每次点击都写 1 ⇒ **input 引脚只能开不能关**。
     * 现在按"是否已全 1"判断，并且位宽 > 1 时在面板里可逐位翻转（toggleInputBit）。
     */
    toggleInput: (id: string) => {
      // R112 更正 R103 的过度解读：用户要的「非运行状态下禁止组件传输信号」禁的是
      //   **信号在电路里传播**，**不是**禁止用户拨输入引脚。沙盒默认就是未运行态，
      //   R103 那样直接 return 会让用户**永远设不了输入初值**。
      //   现在：任何时候都能改输入值；未运行时**跳过 updateGates** ⇒ 信号不传播、灯不亮。
      const p = paperRef.current;
      if (!p) return;
      const c = p.model.getCell(id);
      if (!c) return;
      try {
        const sigs = c.get('outputSignals') || {};
        const v = sigs.out ?? Object.values(sigs)[0];
        const V = (v as any)?.constructor;
        if (!V) return;
        const bits = sbBitsInt((v as any)?.bits ?? c.get('bits'), 1);
        // 全 1 → 全 0，否则 → 全 1（R102：老实现 `String(v)==='1'` 对多位永远不成立 ⇒ 只能开不能关）
        const cur = sbBitStr(v, bits);
        const nextStr = cur === '1'.repeat(bits) ? '0'.repeat(bits) : '1'.repeat(bits);
        const nv = sbMakeVec(V, bits, nextStr);
        if (!nv) return;
        c.set('outputSignals', { ...sigs, out: nv });
        const eng = circuitRef.current;
        // R112：非运行态只改输入值、不传播。⚠ 判据用**引擎实际状态**而不是 `runningRef`
        //   ——后者只是 UI 意图标志：`settings.autoStartSim` 关闭时会被强制置 false
        //   （SandboxCanvas 约 2281 行），但电路仍需要能算出静态值供用户看
        //   （qc-paused「生产包 + 不自动起仿」场景就依赖这个：拨输入 → 灯亮）。
        if (eng && `_engine` in eng && eng._engine && !eng._engine.running) return;
        if (eng && typeof eng.updateGates === 'function') eng.updateGates();
        else flushStaleQueue(() => circuitRef.current);
        commitRef.current();
      } catch { /* ignore */ }
    },
    /** 翻转第 bit 位（位序左＝高位，bitIndex 从面板左侧数起——与 IOPanel 同一约定）——面板里点单个方块用 */
    toggleInputBit: (id: string, bitIndex: number) => {
      // R112 更正 R103 的过度解读：用户要的「非运行状态下禁止组件传输信号」禁的是
      //   **信号在电路里传播**，**不是**禁止用户拨输入引脚。沙盒默认就是未运行态，
      //   R103 那样直接 return 会让用户**永远设不了输入初值**。
      //   现在：任何时候都能改输入值；未运行时**跳过 updateGates** ⇒ 信号不传播、灯不亮。
      const p = paperRef.current;
      if (!p) return;
      const c = p.model.getCell(id);
      if (!c) return;
      try {
        const sigs = c.get('outputSignals') || {};
        const v = sigs.out ?? Object.values(sigs)[0];
        const V = (v as any)?.constructor;
        if (!V) return;
        const bits = sbBitsInt((v as any)?.bits ?? c.get('bits'), 1);
        const pos = bitIndex;                       // R102：位序左＝高位，bitIndex 从左数
        if (pos < 0 || pos >= bits) return;
        const chars = sbBitStr(v, bits).split('');
        chars[pos] = chars[pos] === '1' ? '0' : '1';
        const nv = sbMakeVec(V, bits, chars.join(''));
        if (!nv) return;
        c.set('outputSignals', { ...sigs, out: nv });
        const eng = circuitRef.current;
        // R112：非运行态只改输入值、不传播。⚠ 判据用**引擎实际状态**而不是 `runningRef`
        //   ——后者只是 UI 意图标志：`settings.autoStartSim` 关闭时会被强制置 false
        //   （SandboxCanvas 约 2281 行），但电路仍需要能算出静态值供用户看
        //   （qc-paused「生产包 + 不自动起仿」场景就依赖这个：拨输入 → 灯亮）。
        if (eng && `_engine` in eng && eng._engine && !eng._engine.running) return;
        if (eng && typeof eng.updateGates === 'function') eng.updateGates();
        else flushStaleQueue(() => circuitRef.current);
        commitRef.current();
      } catch { /* ignore */ }
    },
  }), []);

  // ---- 波形监视器：与 Verilog 电路视图共用 WaveformPanel，通道 = 连线 netname ----
  const [waveOpen, setWaveOpen] = useState(false);
  const [memViewCell, setMemViewCell] = useState<any>(null);
  const waveTickRef = useRef(0);
  // 沙盒左栏可调宽度（问题 1）：180–500px、默认 240px——与编译模式侧栏同一套（App.sidebarWidth）
  const [sidebarW, setSidebarW] = useState<number>(() => {
    try { const v = parseFloat(localStorage.getItem('verilog-viz-sandbox-w') || ''); return isNaN(v) ? 240 : Math.min(500, Math.max(180, v)); } catch { return 200; }
  });
  const onSidebarWDragStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    const startX = e.clientX;
    const startW = (document.querySelector('[data-sandbox-sidebar]') as HTMLElement | null)?.getBoundingClientRect().width ?? 200;
    const onMove = (ev: MouseEvent) => {
      const w = Math.min(500, Math.max(180, startW + (ev.clientX - startX)));
      setSidebarW(w);
      try { localStorage.setItem('verilog-viz-sandbox-w', String(w)); } catch { /* best-effort：失败不阻断主流程 */ }
    };
    const onUp = () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); };
    document.addEventListener('mousemove', onMove); document.addEventListener('mouseup', onUp);
  }, []);
  // R591／#26：宿主**现宽**（ResizeObserver 读 `[data-sandbox-pane-root]` 的 clientWidth）——
  // 沙盒侧栏宽度封顶的唯一依据（⛔ 拿视口常量猜：真窗量到 560 视口下宿主只有 212，
  // 而侧栏写死 240＋`flexShrink:0` ⇒ `canScroll:30`、画布那格被挤到 0＝R589 那句"整格不见"的成因）。
  const [hostW, setHostW] = useState(0);
  // 窄格里用户**显式**点过展开＝临时意图（会话态，⛔ 持久化）：它盖过自动收起，否则那颗钮按下去没反应。
  const [sidebarForcedOpen, setSidebarForcedOpen] = useState(false);
  // ⚠ 本批真读出的一颗既存假钮：`sidebarCollapsed`／`onToggleSidebar` 全仓**无人传**（唯一的
  //   `<SandboxSidebar>` 调用点就是这里，prop 走默认值 ⇒ 栏头那颗「收起侧栏」点了没反应）。
  //   落位算式要收起态得有个主人，故这里自己拿：prop 仍是外部权威（它翻脸我们跟随），缺席时吃本地态。
  const [sidebarCollapsedLocal, setSidebarCollapsedLocal] = useState(sidebarCollapsed);
  useEffect(() => { setSidebarCollapsedLocal(sidebarCollapsed); }, [sidebarCollapsed]);
  useEffect(() => {
    const el = paneRootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const read = () => setHostW(el.clientWidth);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const sidebarFit = useMemo(
    () => fitSandboxSidebar(hostW, sidebarW, sidebarCollapsed || sidebarCollapsedLocal, sidebarForcedOpen),
    [hostW, sidebarW, sidebarCollapsed, sidebarCollapsedLocal, sidebarForcedOpen],
  );
  // 宿主宽到不再需要封顶 ⇒ 撤掉那次显式展开的临时意图（下次再变窄重新走自动策略）
  useEffect(() => { if (sidebarForcedOpen && !sidebarFit.capped) setSidebarForcedOpen(false); }, [sidebarForcedOpen, sidebarFit.capped]);

  // palette 分组折叠（问题 4）：默认全部收起，点组头展开——部件太多时不再无限滚动
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(['逻辑门']));
  const toggleGroup = useCallback((name: string) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name); else next.add(name);
      return next;
    });
  }, []);
  // 波形通道/采样桥：实现收口在 lib/sandboxWaveBridge.ts（与编译模式同款通道协议，上限 24）
  const waveGetChannels = useCallback(() => getWaveChannels(paperRef.current), []);
  const waveGetSample = useCallback(() => {
    const values = getWaveSample(paperRef.current);
    if (!values) return null;
    // 采样序号自增：固定 60ms 间隔下即为真实时间轴
    return { tick: waveTickRef.current++, values };
  }, []);
  // 快照只读同一波形桥，不消耗 WaveformPanel 的采样 tick。
  const waveGetValues = useCallback(() => getWaveSample(paperRef.current), []);

  // sim.snapshot / sim.setInputs / sim.readWave 的组件调用面：全部委托给现有 ref、IOHost
  // 与波形回调，不另造仿真或状态。共享 canvasCmd/注册表由协议层接入此对象。
  const simObservationHost = useMemo<SandboxSimObservationHost>(() => ({
    ioHost,
    runningRef,
    circuitRef,
    getSpeedMs: () => settingsStore.getSandboxSettings().simSpeedMs,
    waveGetChannels,
    waveGetValues,
    waveGetSample,
    afterInputsChanged: () => commitRef.current(),
  }), [ioHost, waveGetChannels, waveGetValues, waveGetSample]);
  const simObservation = useMemo<SandboxSimObservation>(() => ({
    snapshot: () => snapshotSandboxSimulation(simObservationHost),
    setInputs: (inputs) => setSandboxSimulationInputs(simObservationHost, inputs),
    readWave: () => readSandboxSimulationWave(simObservationHost),
  }), [simObservationHost]);

  /**
   * 确保仿真在运行。用户与电路交互（点击输入引脚、完成连线）即意味着想看到它工作；
   * 若此时引擎处于停止状态（autoStartSim 被关掉、或误触过「运行/暂停」），
   * 电路会完全冻结 —— 门全部无输出、输入不传播，看起来就像所有逻辑门坏了。
   * 这里自动恢复运行并给出提示，避免这种「死电路」陷阱。
   */
  /**
   * 用户与电路交互（点输入引脚、完成连线）时的运行态处理。
   *
   * ⚠ R105（用户报「选中输入按钮后会自动开启运行，这是错误的」）：
   *   早前这里是 `ensureSimRunning` —— 不管当前是不是用户主动暂停的，一律把仿真拉回运行，
   *   还会 setRunning(true)。等于**用户的交互擅自改变运行状态**，而且与非运行态禁止信号
   *   传输的新规则互相打脸（这里刚把它打开，下一句 toggle 就又因为没在运行被拒）。
   *   现在：
   *     · 用户本来就在运行、只是引擎被连线告警意外停掉 ⇒ 恢复（保住死电路陷阱的兜底）
   *     · 用户主动暂停/停止 ⇒ **不恢复、不改状态**，只提示一句，让用户自己点「运行」
   */
  const ensureSimRunning = useCallback(() => {
    const circuit = circuitRef.current;
    if (!runningRef.current) {
      showToast(t('仿真未在运行——点顶栏「运行」后再交互（当前交互不传输信号）'));
      return;
    }
    // 用户意图是运行中，但引擎实际已停（digitaljs 在连线 warning 时会 stop 整个引擎）
    if (circuit?._engine && !circuit._engine.running && !(paperRef.current?.model?._warnings > 0)) {
      try { startSimClamped(circuit); } catch { /* ignore */ }
      showToast(t('引擎此前被连线告警停止，已自动恢复运行'));
    }
  }, [showToast, startSimClamped]);


  useEffect(() => settingsStore.subscribe(() => setSettings(settingsStore.getSandboxSettings())), []);

  // X25（2026-10-18 现读，用户可见缺陷）：`doc.html` 那侧拉宿主配置是**异步 RPC**，
  // 到店时机通常晚于这张画布建树 ⇒ 建树那次读的还是默认档（autoStartSim=true）。
  // 后果＝用户在设置里关掉「打开沙盒时自动运行仿真」，第一次打开 .djs 仍然自己跑起来
  // （现场证据：`tests/qc-paused.cjs` 在 dist 的 doc 入口上读到灯被驱动）。
  // 这里把同一次决定按**新到的那一份配置**补做一遍。
  // ⚠ "补做"只到用户自己表过态为止：他点过一次「运行 / 暂停」，这张画布的运行态就归他管——
  //   之后哪怕只是改了字号（宿主照样广播 configChanged），也⛔ 拿 `autoStartSim` 把引擎拉回去。
  //   我第一版没这一条，写下的注释还自信地声称"seq 不动所以覆盖不到"——错：改设置就会 seq++。
  const simDecisionSeqRef = useRef(-1);
  const simManualToggleRef = useRef(false);
  useEffect(() => {
    const seq = settingsStore.getHostConfigSeq();
    if (seq === simDecisionSeqRef.current) return;
    const circuit = circuitRef.current;
    // 画布还没建起来＝这次不算"晚到的配置"（建树那次会自己去读**现读**的档，见上面 1637 那一段），
    // ⛔ 在这里把 seq 记掉——记掉就等于把这一次更新吞了，晚到的配置再也不补做。
    if (!circuit || !paperRef.current) return;
    simDecisionSeqRef.current = seq;
    if (simManualToggleRef.current) return;
    if (settings.autoStartSim) {
      runningRef.current = true;
      setRunning(true);
      try { startSimClamped(circuit); } catch { /* 引擎内部状态不允许时保持现状 */ }
    } else {
      runningRef.current = false;
      setRunning(false);
      try { circuit.stop(); } catch { /* 同上 */ }
    }
  }, [settings, startSimClamped]);

  const gridSize = Math.max(1, settings.gridSize || 16);
  // R392 深自检（①-P2-5）：gridSize 走 ref——pasteClipboard 直引 gridSize 变量导致身份随设置变
  // ⇒ 大 effect 重跑 ⇒ historyRef 清零（undo 栈断，r18[8] 实测）。ref 断链：回调身份恒定，
  // 实际值每次渲染同步（读方走 ref.current 拿现值）。
  const gridSizeRef = useRef(gridSize);
  gridSizeRef.current = gridSize;
  // MUST be stable: it is a dependency of the align/distribute/nudge callbacks, which are in
  // turn dependencies of the paper-building effect. Recreating it on every render makes that
  // effect re-run constantly and wipe whatever was just added.
  // R392 深自检：⛔ [gridSize] dep——snapVal 内部走 settingsStore 动态读（现值），dep 冗余且
  // 身份变化会连锁拖重 pasteClipboard → 大 effect → undo 栈断。空 deps＝恒定身份。
  const snapVal = useCallback((v: number) => {
    const s = settingsStore.getSandboxSettings();
    const g = Math.max(1, s.gridSize || 16);
    return s.snapToGrid ? Math.round(v / g) * g : Math.round(v);
  // 动态读 store，⛔ dep（r18[8] undo 栈断根因）
  }, []);

  // Create a cell by type at given position. `id` must be supplied at construction when
  // restoring a saved graph (see loadCells).
  const spawnCell = useCallback((type: string, x: number, y: number, id?: string, extra?: Record<string, any>) => {
    const paper = paperRef.current;
    if (!paper) return null;
    const digitaljs = (window as any).digitaljs;
    const CellClass = digitaljs?.cells?.[type];
    if (!CellClass) return null;
    try {
      const bits = settingsStore.getSandboxSettings().defaultBits || 1;
      const args: any = { type, position: { x, y } };
      if (type === 'Dff') {
        // D 触发器：必须带 polarity.clock，否则没有 clk 引脚，做不了时序电路
        args.bits = bits;
        args.polarity = { clock: 1 };
      } else if (type === 'Display7') {
        args.bits = 8; // 七段数码管固定 8 位段码（a–g + dp）
      } else if (ARITH_TYPES.includes(type)) {
        // 加减乘（Arith21）的 bits 必须是 {in1,in2,out} 对象 —— 端口按 t.in1 逐位取宽，
        // 传数字会让端口位宽变成 undefined（0 位），输入成为空向量、输出恒为 0。
        // 输出位宽按运算规则加宽，避免静默溢出（乘法 2N 位、加减含进位/借位 N+1 位）。
        args.bits = type === 'Negation' ? { in: bits, out: bits } : arithBits(type, bits);
      } else if (MUX_TYPES.includes(type)) {
        // 选择器：默认 2 位 sel = 4 路输入（1 位 sel 只有 2 路，做不了像样的多路复用）
        args.bits = type === 'Mux1Hot' ? { in: bits, sel: Math.max(2, bits) } : { in: bits, sel: 2 };
      } else if (COMPARE_TYPES.includes(type)) {
        args.bits = { in1: bits, in2: bits }; // 比较器输出固定 1 位
      } else if (SHIFT_TYPES.includes(type)) {
        // 移位量端口位宽 = ceil(log2(位宽))
        args.bits = { in1: bits, in2: Math.max(1, Math.ceil(Math.log2(Math.max(2, bits)))), out: bits };
      } else if (SPARSE_MUX_TYPES.includes(type)) {
        // 稀疏选择器：行数 = 案件数（＋默认分支那一行），不是 2^sel。
        // r69 现场读数：inputs=['0','1','3'] 且 default_input=true ⇒ 端口 sel,out,in0..in3、高 72。
        const cases: string[] = (Array.isArray(extra?.inputs) ? extra.inputs : ['0', '1']).map((x) => String(x));
        const dflt = extra?.default_input === true;
        args.inputs = cases;
        args.default_input = dflt;
        args.bits = extra?.bits ?? { in: bits, sel: sparseSelBits(cases, cases.length + (dflt ? 1 : 0)) };
        args.size = { width: 40, height: 16 * (cases.length + (dflt ? 1 : 0)) + 8 };
      } else if (EXTEND_TYPES.includes(type)) {
        // 位扩展：单线（1 位）→ 总线的标准转换；零扩展补 0、符号扩展补符号位
        args.extend = extra?.extend ?? { input: 1, output: Math.max(4, bits) };
      } else if (REDUCE_TYPES.includes(type)) {
        // 归约门：总线 → 1 位（与位扩展互逆）
        args.bits = Math.max(2, bits);
      } else if (type === 'NumDisplay' || type === 'NumEntry') {
        // 总线终端：直接显示/输入总线数值，位宽至少 4（1 位没意义）
        args.bits = Math.max(4, bits);
      } else if (type === 'BusGroup' || type === 'BusUngroup') {
        // 总线合/拆：digitaljs 把 groups 当**每组位宽的数组**用（`groups.length`
        // 算高度、`groups.entries()` 生成 in0..inN 端口）。按 Map 传会让它读到
        // undefined.length → 原生高度 NaN（joint 报 `<rect> height: Expected
        // length, "NaN"`），且存档/回读时端口整套错掉。
        const widths: number[] = normalizeGroups(extra?.groups) ?? Array.from({ length: Math.max(4, bits) }, () => 1);
        args.groups = widths;
        args.size = { width: 40, height: 16 * widths.length + 8 };
      } else if (type === 'BusSlice') {
        // 切总线：从 total 位总线里取 [first, first+count) 一段。
        // 默认取 1 位（总线 → 单线），这是分线体系最常用的方向；total 跟随位宽设置。
        args.slice = extra?.slice ?? { first: 0, count: 1, total: Math.max(4, bits) };
        args.size = { width: 40, height: 24 };
      } else if (type === 'Memory') {
        // 存储器（RAM）：端口由 rdports/wrports 数组生成——元素含 clock_polarity 才有 clk
        // 引脚（否则写入永远不发生）。默认 8 位数据 × 3 位地址（8 字），读/写口各一带时钟。
        // （此前 bits 跟随 defaultBits=1，放出来只有 1 位数据宽，基本没法用）
        const nBits = extra?.bits ?? Math.max(8, bits);
        const abits = extra?.abits ?? 3;
        args.bits = nBits;
        args.abits = abits;
        args.rdports = extra?.rdports ?? [{ clock_polarity: 1 }];
        args.wrports = extra?.wrports ?? [{ clock_polarity: 1 }];
        // 行数按端口实际生成数算（无 clk / en / rst 的口只有 addr+data 两行）——
        // 之前一律按 3 行算，无时钟的读口（组合 ROM）会多出一行空白。
        args.size = { width: 88, height: 16 * memPortRows(args) + 8 };
      } else if (type === 'FSM') {
        // digitaljs 的 FSM.initialize 按 bits{in,out} 生成 in/out 端口、按 polarity 生成 clk/arst，
        // 再用 states 画状态图的圆圈、用 trans_table 画弧线（cells/FSM.mjs:9-60）。这些都列在
        // 「不支持运行时修改」名单里，改任何一项都要走 reconfigureCell 重建。
        args.bits = extra?.bits ?? { in: 1, out: 1 };
        args.polarity = extra?.polarity ?? { clock: 1, arst: 1 };
        args.states = extra?.states ?? 2;
        args.init_state = extra?.init_state ?? 0;
        args.trans_table = extra?.trans_table ?? [];
      } else if (type === 'Constant') {
        args.constant = '0'.repeat(Math.max(1, bits)); // 常量的位数 = 常量字符串长度
      } else {
        args.bits = bits;
      }
      // 存档恢复：器件特有配置以存档为准（放在默认值之后合并）
      if (extra) Object.assign(args, extra);
      if (type === 'Memory') {
        // 端口表可能被 extra 整体换掉（存档 / 端口配置窗），高度必须按最终表重算
        args.bits = args.bits ?? Math.max(8, bits);
        args.abits = args.abits ?? 3;
        args.size = { width: 88, height: 16 * memPortRows(args) + 8 };
      }
      if (id) args.id = id;
      if (!NATIVE_SIZE_TYPES.includes(type)) {
        args.size = PORT_TYPES.includes(type) ? { width: 30, height: 30 } : { width: 60, height: 32 };
      }
      const cell = new CellClass(args);
      paper.model.addCell(cell);
      if (type === 'BusGroup' || type === 'BusUngroup') {
        // 总线合/拆的基类不算高度（原生 NaN），渲染出来只有十几像素，
        // 多个端口叠在一起 —— 拖线会落到错误端口被「单驱动」规则拒绝。
        // 按组数钉高度（16×n+8，与 BusRegroup 同式）并重排端口。
        try {
          const gn = normalizeGroups(cell.get('groups'))?.length ?? 4;
          cell.prop('size/height', 16 * gn + 8);
          const ports = cell.get('ports');
          if (ports) cell.set('ports', { ...ports });
        } catch { /* ignore */ }
      }
      // digitaljs "Box" cells (Button/Lamp/Clock) and Subcircuit auto-resize themselves on
      // first render, but the port layout is computed at the ORIGINAL width and never
      // re-laid-out — leaving the port dots floating away from the (now resized) body.
      // Pin the width and force one port re-layout so body and pins finally agree.
      if (IO_TYPES.includes(type)) {
        try {
          cell.set('box_resized', true);
          if (cell.size().width !== 60) cell.prop('size/width', 60);
        } catch { /* non-box cell */ }
      }
      if (IO_TYPES.includes(type) || type === 'Subcircuit') {
        try {
          const ports = cell.get('ports');
          if (ports) cell.set('ports', { ...ports });
        } catch { /* ignore */ }
      }
      return cell;
    } catch { return null; }
  }, []);

  /** 新增部件落在当前视口中心（缩放/平移后也不会跑出视野） */
  const viewportCenter = useCallback(() => {
    const paper = paperRef.current;
    if (!paper?.el) return { x: 120, y: 120 };
    const r = paper.el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    // 确定性错开，取代原先的随机抖动（Math.random()*80-40）。
    // 随机抖动最大只错开 80px，而部件模型宽度约 60px，无法保证分离 —— 连续放置的部件
    // 时好时坏地重叠，导致新部件盖住旧部件、端口拖拽落空且结果不可复现。
    // 这里按「屏幕像素」固定步长依次尝试槽位：屏幕步长恒定，所以放大时偏移量不会
    // 被缩放放大而把部件顶出可视区，同时步长(150px)恒大于部件屏幕尺寸从而避免重叠。
    const stepX = 150, stepY = 110, cols = 3;
    const occupied = (p: { x: number, y: number }) => paper.model.getCells().some((cell: any) => {
      if (typeof cell.isLink === 'function' && cell.isLink()) return false;
      const q = cell.position();
      return Math.abs(q.x - p.x) < 70 && Math.abs(q.y - p.y) < 44;
    });
    let last = { x: 120, y: 120 };
    for (let i = 0; i < cols * 2; i++) {
      const mp = paper.clientToLocalPoint(cx + (i % cols) * stepX, cy + Math.floor(i / cols) * stepY);
      const cand = { x: Math.round(mp.x), y: Math.round(mp.y) };
      if (!occupied(cand)) return cand;
      last = cand;
    }
    return last;
  }, []);

  const commit = useCallback(() => {
    const paper = paperRef.current;
    if (!paper) return;
    if (docRef.current && paper.model.getCells().length > 0) setDocEmptyGuideHiddenFor(docRef.current.name);
    // 每次改动后都尝试播种：用户边搭边连出的反馈环（或非门锁存器 / D 触发器）
    // 同样会锁在 x，只靠重建时播种一次救不了。只播种输出仍为 x 的门，安全无副作用。
    try { seedGateOutputs((window as any).digitaljs, paper); } catch { /* best effort */ }
    // 引擎自愈：digitaljs 在连线 warning 时 stop 整个引擎且永不自启。用户修好坏线
    // （warning 归零）后的任意操作都会走 commit —— 此时若运行开关仍是「开」就把引擎拉起
    try {
      const circuit = circuitRef.current;
      if (runningRef.current && circuit?._engine && !circuit._engine.running && !(paper.model._warnings > 0)) {
        startSimClamped(circuit);
        showToast(t('引擎此前被连线告警停止，已自动恢复运行'));
      }
    } catch { /* best effort */ }
    const h = historyRef.current;
    try {
      const snap = JSON.stringify(serializePaper(paper));
      if (h.stack[h.idx] !== snap) {
        h.stack = h.stack.slice(0, h.idx + 1);
        h.stack.push(snap);
        if (h.stack.length > 80) h.stack.shift();
        h.idx = h.stack.length - 1;
        forceUpdate(n => n + 1);
        // R37b：每次变更即刻落盘（此前只进撤销栈，画布内容要等切文件/切面板/
        // 卸载才持久化 —— reload 直接丢掉未切换过的内容，r34[8] 回归根因）。
        // 文档模式落盘改走 doc.onCommit（DocApp 立即发给宿主，X18）。
        if (docRef.current) {
          try { docRef.current.onCommit(stripBoundInlineJson(snap, scopeRef.current)); } catch { /* best effort */ }
        } else if (activeFileRef.current && activeFileRef.current.kind !== 'gate') {
          try { sandboxStore.save(activeFileRef.current.id, stripBoundInlineJson(snap, scopeRef.current)); } catch { /* best effort */ }
        }
      }
    } catch { /* ignore */ }
  }, [showToast, startSimClamped]);

  const rebuildFromJson = useCallback((json: string) => {
    const paper = paperRef.current;
    if (!paper) return;
    const digitaljs = (window as any).digitaljs;
    setSelectionRef.current([]);
    try {
      [...paper.model.getCells()].forEach((c: any) => { try { c.remove(); } catch { /* best-effort：失败不阻断主流程 */ } });
      // R468（r18[8]）：undo/redo 的 rebuild 必须 faithful——快照逐字节还原（内部 id 不漂，
      // commit 快照比对才认得出"没变"），开档路径（loadCells 其他消费方）不受影响。
      // F9（loomy-found 卷三）：高频路径 ⛔ toast（undo/redo 一步一弹＝刷屏）——丢属性进控制台。
      loadCells(paper, digitaljs, json, spawnCell, wireCountRef, {
        scope: scopeRef.current, faithful: true,
        onLoss: (losses: LoadLoss[]) => { console.warn('[sandboxLoad] rebuild 未还原', losses); },
      });
    } catch { /* corrupted snapshot — ignore */ }
    scheduleDrcRef.current();
  }, [spawnCell]);

  const undo = useCallback(() => {
    const h = historyRef.current;
    if (h.idx <= 0) { showToast(t('没有更早的操作了')); return; }
    h.idx -= 1;
    rebuildFromJson(h.stack[h.idx]);
    forceUpdate(n => n + 1);
    // N2／卷八十一：撤销也是变更——落盘腿补上（R37b 同款口径，此前 undo 只回画面不回盘，
    // 绑定表更不随回＝"撤了还照旧解析"的半撤销错觉正根）。commit 自带快照比对，⛔ 重复写。
    commit();
  }, [rebuildFromJson, showToast, commit]);

  const redo = useCallback(() => {
    const h = historyRef.current;
    if (h.idx >= h.stack.length - 1) { showToast(t('没有可重做的操作')); return; }
    h.idx += 1;
    rebuildFromJson(h.stack[h.idx]);
    forceUpdate(n => n + 1);
    commit();   // N2：与 undo 对称——重做也是变更，同腿落盘
  }, [rebuildFromJson, showToast, commit]);

  const doAddCell = useCallback((item: PaletteItem | string) => {
    const type = typeof item === 'string' ? item : item.type;
    const extra = typeof item === 'string' ? undefined : item.extra;
    const c = viewportCenter();
    const cell = spawnCell(type, snapVal(c.x), snapVal(c.y), undefined, extra);
    void 0;
    if (cell && PORT_TYPES.includes(type)) {
      const paper = paperRef.current;
      const same = paper ? paper.model.getCells().filter((x: any) => x.get('type') === type).length : 1;
      const prefix = type === 'Input' ? 'in' : 'out';
      try { cell.set('net', `${prefix}${same}`); } catch { /* best-effort：失败不阻断主流程 */ }
    }
    if (cell) {
      setSelectionRef.current([cell.id]);
      commitRef.current();
      // 合线器 / 分线器一放下就问位宽方案：1/2/4/8 位分组互转是它们的主用途，
      // 默认 4×1 位对多数场景都不对，放完再让用户去菜单里翻配置等于没给功能。
      if (type === 'BusGroup' || type === 'BusUngroup') {
        const groups: any = cell.get('groups');
        const widths = normalizeGroups(groups) ?? [1, 1, 1, 1];
        setBusTotal(widths.reduce((a, b) => a + Number(b), 0) || 4);
        setBusGroupW(Number(widths[0]) || 1);
        setBusDlg({ cellId: String(cell.id), type });
      }
    }
  }, [spawnCell, viewportCenter, snapVal]);

  /** 在指定屏幕坐标处放置部件（右键菜单「放置部件」用），而不是视口中心 */
  const placeAt = useCallback((item: PaletteItem | string, clientX: number, clientY: number) => {
    const paper = paperRef.current;
    if (!paper) return;
    const type = typeof item === 'string' ? item : item.type;
    const extra = typeof item === 'string' ? undefined : item.extra;
    const p = paper.clientToLocalPoint(clientX, clientY);
    // 减去半个器件尺寸，让部件以点击点为中心
    const cell = spawnCell(type, snapVal(p.x - 30), snapVal(p.y - 16), undefined, extra);
    if (!cell) return;
    if (PORT_TYPES.includes(type)) {
      const same = paper.model.getCells().filter((x: any) => x.get('type') === type).length;
      const prefix = type === 'Input' ? 'in' : 'out';
      try { cell.set('net', `${prefix}${same}`); } catch { /* best-effort：失败不阻断主流程 */ }
    }
    setSelectionRef.current([cell.id]);
    commitRef.current();
  }, [spawnCell, snapVal]);

  // ---- selection / clipboard / transform helpers ----

  const deleteSelection = useCallback(() => {
    const paper = paperRef.current;
    if (!paper) return;
    const ids = [...selectionRef.current];
    if (!ids.length) return;
    for (const id of ids) {
      const c = paper.model.getCell(id);
      if (c) { try { c.remove(); } catch { /* best-effort：失败不阻断主流程 */ } }
    }
    setSelectionRef.current([]);
    scheduleDrcRef.current();
    commitRef.current();
  }, []);

  const copySelection = useCallback(() => {
    const paper = paperRef.current;
    if (!paper) return;
    // R11.1：收集器抽到 lib/sandboxClipboard（纯函数，node 单测直钉）——
    // 旧内联白名单漏 mirror/ctorParams 整套/memdataInit/order，粘贴丢镜像形状、
    // 丢控制脚、常量归零、Memory 端口配置与内容全丢。白名单现与 serializePaper
    // /loadCells 同源（均吃 deviceParams 的清单）。
    const clip = collectClipboardCells(paper, selectionRef.current);
    if (!clip) return;
    clipboardRef.current = clip;
  }, []);

  const pasteClipboard = useCallback(() => {
    const paper = paperRef.current;
    const clip = clipboardRef.current;
    const digitaljs = (window as any).digitaljs;
    if (!paper || !clip || !clip.cells.length) return;
    const idMap = new Map<number, string>();
    const newIds: string[] = [];
    for (const c of clip.cells) {
      const pos = c.position || { x: 50, y: 50 };
      let cell: any;
      if (c.type === 'Subcircuit') {
        const Graph = (paper.model as any).constructor;
        const inner = buildInnerGraph(digitaljs, Graph, c.subcircuitGraph, paper.model._display3vl);
        cell = new digitaljs.cells.Subcircuit({
          type: 'Subcircuit', graph: inner, subcircuitGraph: serializeGraphCells(inner),
          celltype: c.celltype || '',
          position: { x: snapVal((pos.x || 50) + gridSizeRef.current), y: snapVal((pos.y || 50) + gridSizeRef.current) },
        });
        paper.model.addCell(cell);
        try {
          const ports = cell.get('ports');
          if (ports) cell.set('ports', { ...ports });
        } catch { /* best-effort：失败不阻断主流程 */ }
      } else {
        // R11.1：构造期参数必须在构造时给（事后 set 会被 digitaljs 的
        // _unsupportedPropChanges 回滚）——clipCellExtra 折 ctorParams 整套
        // ＋Memory 的 memdata 构造期注入（R28 根因链同一句）；注释另带 attrs/size。
        cell = spawnCell(c.type, snapVal((pos.x || 50) + gridSizeRef.current), snapVal((pos.y || 50) + gridSizeRef.current), undefined,
          { ...clipCellExtra(c), ...(c.type === ANNOTATION_TYPE ? { attrs: c.attrs, size: c.size } : {}) });
      }
      if (!cell) continue;
      // R11.1：构造期参数已在上面 spawnCell 的 extra 里整套传入（事后 set 会被 digitaljs
      // 的 _unsupportedPropChanges 回滚）；这里只恢复运行时可 set 的字段＋镜像重挂。
      try { if (c.bits != null) cell.set('bits', c.bits); } catch { /* best-effort：失败不阻断主流程 */ }
      try { if (c.net != null) cell.set('net', c.net); } catch { /* best-effort：失败不阻断主流程 */ }
      try { if (c.label != null) cell.set('label', c.label); } catch { /* best-effort：失败不阻断主流程 */ }
      try { if (c.propagation != null) cell.set('propagation', c.propagation); } catch { /* best-effort：失败不阻断主流程 */ }
      try { if (c.order != null) cell.set('order', c.order); } catch { /* best-effort：失败不阻断主流程 */ }
      try { if (c.angle) cell.set('angle', c.angle); } catch { /* best-effort：失败不阻断主流程 */ }
      // 镜像态恢复：mirror 是器件本地轴语义（R113），粘贴后必须重挂 applyMirror
      // （loadCells 同款路径——函数不序列化，载入/重建后必须重挂）。
      if (c.mirror && (c.mirror.h || c.mirror.v)) {
        try { applyMirror(cell, paper); } catch { /* ignore */ }
      }
      if (c.idx != null) idMap.set(c.idx, cell.id);
      newIds.push(cell.id);
    }
    for (const l of clip.links) {
      const sid = idMap.get(l.from as number);
      const tid = idMap.get(l.to as number);
      if (!sid || !tid) continue;
      try {
        paper.model.addCell(new digitaljs.cells.Wire({
          source: { id: sid, port: l.fromPort },
          target: { id: tid, port: l.toPort },
          signal: 'x', netname: `N${++wireCountRef.current}`,
        }));
      } catch { /* skip */ }
    }
    setSelectionRef.current(newIds);
    scheduleDrcRef.current();
    commitRef.current();
  // R468（r18[8] 第二触发器收口）：⛔ gridSize dep——身体读的是 gridSizeRef.current（R392 断链
  // 改了身体漏了 deps），这颗死 dep 让网格设置变更→pasteClipboard 换身份→大 effect 重跑→
  // historyRef 清零＝undo 栈断（R464 修 snapVal 后仍在册的第二条链）。spawnCell 恒定身份。
  }, [spawnCell, snapVal]);

  const duplicateSelection = useCallback(() => { copySelection(); pasteClipboard(); }, [copySelection, pasteClipboard]);

  const selectAll = useCallback(() => {
    const paper = paperRef.current;
    if (!paper) return;
    setSelectionRef.current(paper.model.getCells().filter((c: any) => !c.isLink()).map((c: any) => c.id));
  }, []);

  const rotateSelection = useCallback((deg: number) => {
    const paper = paperRef.current;
    if (!paper) return;
    const ids = [...selectionRef.current].filter(id => {
      const c = paper.model.getCell(id);
      return c && !c.isLink();
    });
    if (!ids.length) return;
    if (ids.length === 1) {
      const c = paper.model.getCell(ids[0]);
      try {
        // R113：旋转是**纯角度变更**。mirror 已是器件本地语义、形状与锚点作为整体
        // 随旋转变，所以这里**绝不能**再调 applyMirror —— 那会把镜像轴按新 angle
        // 重新解释一遍（旧实现正是如此，导致「镜像后一旋转就整体错乱」）。
        c.rotate(deg);
      } catch { /* unsupported */ }
      commitRef.current();
      return;
    }
    // 多选：绕**选区包围盒中心**整体旋转。⚠ 不能用 joint 的 rotate(deg,false,origin)：
    // 其轨道量是 `angle - deg`（源码 joint.js:18068），对**已带角度**的器件轨道量
    // 变成 deg-a —— angle=90 的器件轨道为 0（原地自旋）、angle=180 甚至反向
    // （R100 用户实测「每个部件只围绕自身中心旋转」的根因）。手工实现：
    // 中心绕 origin 公转＋自身角度自增，两步都走模型层，与 a 无关。
    //
    // ⚠ R113 实测：joint 的 `getBBox()` **不随 angle 变化**（恒等于 pos + size，
    //   And 在 angle=0/45/90/180/270 下 bbox 全是 [672,432,60,32]），而
    //   `c.rotate(90)` **只改 angle、位置纹丝不动**（实测 start=0/45/90/180/270
    //   分别得到 90/135/180/270/0，posBefore ≡ posAfter）。
    //   ⇒ bbox 中心 == joint 的旋转中心，用它算 origin 与公转落点是正确的。
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const cells = ids.map(id => paper.model.getCell(id));
    for (const c of cells) {
      const b = c.getBBox();
      minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.width); maxY = Math.max(maxY, b.y + b.height);
    }
    const origin = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    for (const c of cells) {
      try {
        const b = c.getBBox(); // 旋转中心（实测与 angle 无关）
        const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
        const dx = cx - origin.x, dy = cy - origin.y;
        const nx = origin.x + dx * cos - dy * sin;
        const ny = origin.y + dx * sin + dy * cos;
        c.rotate(deg); // 自旋（纯角度变更，不碰 mirror）
        const s = c.get('size') || c.size();
        c.position(nx - s.width / 2, ny - s.height / 2); // 公转到新中心
      } catch { /* unsupported */ }
    }
    commitRef.current();
  }, []);

  /**
   * 镜像翻转（水平/垂直）。状态存 cell 的 mirror 属性（随存档走），落地在 cellMirror 单一主人。
   *
   * R102：**多选＝整个选区一起镜像**（用户原话「没有做到翻转多个选中部件整体」）。
   * R113：**单选与多选走同一个 flipCell**——屏幕镜像 ≡「本地轴取反 + 角度取反」
   *   （推导见 cellMirror.flipCell 注释），角度取反已由 flipCell 内部完成，
   *   多选路径**绝不能**再 `rotate(-2a)`，否则角度被取反两遍 ≡ 什么都没做。
   * 多选相对单选只多一件事：器件中心关于**选区包围盒中心**对称（`2*origin - c`）。
   *   （实测 joint 的 getBBox() 不随 angle 变化，bbox 中心就是旋转中心，用它算 origin 正确。）
   */
  const flipSelection = useCallback((dir: 'h' | 'v') => {
    const paper = paperRef.current;
    if (!paper) return;
    const ids = [...selectionRef.current].filter(id => {
      const c = paper.model.getCell(id);
      return c && !c.isLink();
    });
    if (!ids.length) return;
    if (ids.length === 1) {
      try { flipCell(paper.model.getCell(ids[0]), dir, paper); } catch { /* unsupported */ }
      commitRef.current();
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const cells = ids.map(id => paper.model.getCell(id));
    for (const c of cells) {
      const b = c.getBBox();
      minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.width); maxY = Math.max(maxY, b.y + b.height);
    }
    const origin = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
    for (const c of cells) {
      try {
        // 位置必须**先算后落**：flipCell 会改 angle，但实测 getBBox() 不随 angle 变化，
        // 所以先取中心、再翻、最后把器件中心摆到对称位置——两步互不干扰。
        const b = c.getBBox();
        const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
        const nx = dir === 'h' ? 2 * origin.x - cx : cx;
        const ny = dir === 'v' ? 2 * origin.y - cy : cy;
        flipCell(c, dir, paper);              // 形状镜像 + 角度取反（都在 flipCell 内）
        const s = c.get('size') || c.size();
        c.position(nx - s.width / 2, ny - s.height / 2);   // 位置对称
      } catch { /* unsupported */ }
    }
    commitRef.current();
  }, []);

  /** 多选对齐：left/right/hcenter/top/bottom/vcenter */
  const alignSelection = useCallback((mode: string) => {
    const paper = paperRef.current;
    if (!paper) return;
    const cells = [...selectionRef.current].map(id => paper.model.getCell(id)).filter((c: any) => c && !c.isLink());
    if (cells.length < 2) return;
    const bb = cells.map((c: any) => c.getBBox());
    const minX = Math.min(...bb.map(b => b.x));
    const maxX = Math.max(...bb.map(b => b.x + b.width));
    const minY = Math.min(...bb.map(b => b.y));
    const maxY = Math.max(...bb.map(b => b.y + b.height));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    cells.forEach((c: any) => {
      const b = c.getBBox();
      const p = c.position();
      let nx = p.x, ny = p.y;
      if (mode === 'left') nx = p.x + (minX - b.x);
      else if (mode === 'right') nx = p.x + (maxX - (b.x + b.width));
      else if (mode === 'hcenter') nx = p.x + (cx - (b.x + b.width / 2));
      else if (mode === 'top') ny = p.y + (minY - b.y);
      else if (mode === 'bottom') ny = p.y + (maxY - (b.y + b.height));
      else if (mode === 'vcenter') ny = p.y + (cy - (b.y + b.height / 2));
      try { c.set('position', { x: snapVal(nx), y: snapVal(ny) }); } catch { /* best-effort：失败不阻断主流程 */ }
    });
    commitRef.current();
  }, [snapVal]);

  /** 多选等距分布：horizontal / vertical */
  const distributeSelection = useCallback((axis: 'h' | 'v') => {
    const paper = paperRef.current;
    if (!paper) return;
    const cells = [...selectionRef.current].map(id => paper.model.getCell(id)).filter((c: any) => c && !c.isLink());
    if (cells.length < 3) return;
    const sorted = [...cells].sort((a: any, b: any) => {
      const ba = a.getBBox(), bb = b.getBBox();
      return axis === 'h' ? (ba.x + ba.width / 2) - (bb.x + bb.width / 2) : (ba.y + ba.height / 2) - (bb.y + bb.height / 2);
    });
    const first = sorted[0].getBBox();
    const last = sorted[sorted.length - 1].getBBox();
    const startC = axis === 'h' ? first.x + first.width / 2 : first.y + first.height / 2;
    const endC = axis === 'h' ? last.x + last.width / 2 : last.y + last.height / 2;
    const step = (endC - startC) / (sorted.length - 1);
    sorted.forEach((c: any, i: number) => {
      if (i === 0 || i === sorted.length - 1) return;
      const b = c.getBBox();
      const p = c.position();
      const target = startC + step * i;
      if (axis === 'h') c.set('position', { x: snapVal(p.x + (target - (b.x + b.width / 2))), y: p.y });
      else c.set('position', { x: p.x, y: snapVal(p.y + (target - (b.y + b.height / 2))) });
    });
    commitRef.current();
  }, [snapVal]);

  const nudgeSelection = useCallback((dx: number, dy: number) => {
    const paper = paperRef.current;
    if (!paper) return;
    const ids = [...selectionRef.current];
    if (!ids.length) return;
    for (const id of ids) {
      const c = paper.model.getCell(id);
      if (!c || c.isLink()) continue;
      const p = c.position();
      try { c.set('position', { x: snapVal(p.x + dx), y: snapVal(p.y + dy) }); } catch { /* best-effort：失败不阻断主流程 */ }
    }
  }, [snapVal]);

  const zoomBy = useCallback((factor: number) => {
    const paper = paperRef.current;
    if (!paper) return;
    const cur = paper.scale().sx || 1;
    paper.scale(Math.max(0.3, Math.min(3, cur * factor)));
  }, []);

  const resetView = useCallback(() => {
    const paper = paperRef.current;
    if (!paper) return;
    paper.scale(1);
    paper.translate(0, 0);
  }, []);

  const zoomToFit = useCallback(() => {
    const paper = paperRef.current;
    if (!paper) return;
    try { paper.scaleContentToFit({ padding: 40, maxScale: 1.5, minScale: 0.3 }); } catch { /* best-effort：失败不阻断主流程 */ }
  }, []);

  const bringToFront = useCallback((front: boolean) => {
    const paper = paperRef.current;
    if (!paper) return;
    for (const id of selectionRef.current) {
      const c = paper.model.getCell(id);
      if (!c) continue;
      try { front ? c.toFront() : c.toBack(); } catch { /* best-effort：失败不阻断主流程 */ }
    }
    // R541·C7（18 号档）：z 序是序列化面（serialize 带 z）——旧形改完不 commit ⇒
    // 层序变更不入撤销栈也不落盘，重开/undo 层序回潮。commit 按快照比对去重，
    // 无变更不推栈（同 setProp 的收尾形状）。
    commitRef.current();
  }, []);

  const setProp = useCallback((id: string, prop: string, value: any) => {
    const paper = paperRef.current;
    if (!paper) return;
    const cell = paper.model.getCell(id);
    if (!cell) return;
    try { cell.set(prop, value); } catch { /* best-effort：失败不阻断主流程 */ }
    scheduleDrcRef.current();
    commitRef.current();
  }, []);

  /**
   * 重建器件：digitaljs 把 groups / slice / extend / bits(部分器件) / initial 等列为
   * 「暂不支持运行时修改」——直接 set 会被回滚并告警。改这些只能重建器件。
   * 重建会保留 id / 位置 / 标签，并按 port id 逐个接回原连线（端口不存在的连线丢弃）。
   */
  const reconfigureCell = useCallback((id: string, extra: Record<string, any>) => {
    const paper = paperRef.current;
    if (!paper) return null;
    const old = paper.model.getCell(id);
    if (!old) return null;
    const digitaljs = (window as any).digitaljs;
    const type = String(old.get('type') || '');
    // ⚠ 构造参数先按**老器件现有的整套**取一份（`ctorParams` 与存／取档同一位主人），再让 extra 覆盖：
    //   `spawnCell` 每一项都有默认值，**没传的那一项会静默回到默认**。现场形状：只传 `{bits, polarity}`
    //   的「位宽」会把 `initial` 抹回 `x`；只传 `{bits, initial, polarity}` 的「初始值」会把
    //   `arst_value`／`srst_value`／`enable_srst`／`no_data` 抹掉 —— 器件数、连线数、端口名全对，
    //   只有仿真变了（R48 那一族的形状）。反之 extra 里显式给 `undefined`＝**这一项要清掉**
    //   （关掉某一脚时它的复位值要跟着没），所以合并后还要删掉 undefined 的键。
    const merged: Record<string, any> = { ...ctorParams(old), ...extra };
    for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k];
    // Memory 的数据位宽不在 CTOR_PARAM_KEYS 里（`ctorParams` 只认存档那种形状），单独带一份
    if (type === 'Memory' && merged.bits === undefined && old.get('bits') != null) merged.bits = old.get('bits');
    // UI-77：重建前把运行中的 RAM/ROM 内容迁到新几何；迁不过去＝取消本次重配置，
    // 不能静默造一颗空白存储器再 commit 覆盖原档。
    if (type === 'Memory' && merged.memdata === undefined) {
      const liveMem = (old as any).memdata;
      if (liveMem) {
        try {
          const srcBits = Number(liveMem.bits);
          const srcWords = Number(liveMem.words);
          const dstBits = Number(merged.bits ?? srcBits);
          const abits = Number(merged.abits ?? old.get('abits') ?? 3);
          const explicitWords = Number(merged.words);
          const dstWords = Number.isSafeInteger(explicitWords) && explicitWords > 0
            ? explicitWords
            : (Number.isSafeInteger(abits) && abits >= 1 && abits <= 16 ? 1 << abits : 0);
          if (!Number.isSafeInteger(srcBits) || srcBits < 1 || !Number.isSafeInteger(srcWords) || srcWords < 0
            || !Number.isSafeInteger(dstBits) || dstBits < 1 || dstWords < 1) throw new Error('invalid memory geometry');
          if (srcBits === dstBits && srcWords === dstWords) {
            merged.memdata = liveMem.toJSON();
          } else {
            const MemCtor = liveMem.constructor as any;
            const next = new MemCtor(dstBits, dstWords);
            const keep = Math.min(srcWords, dstWords);
            for (let i = 0; i < keep; i++) {
              const v = liveMem.get(i);
              const VecCtor = v.constructor as any;
              next.set(i, VecCtor.fromBin(v.toBin(), dstBits));
            }
            merged.memdata = next.toJSON();
          }
        } catch {
          showNotice(t('存储器内容无法迁移到新配置，已取消重配置；请先导出或清空内容再试。'), { severity: 'warn' });
          return null;
        }
      } else if (old.get('memdata')) {
        merged.memdata = old.get('memdata');
      }
    }
    // 记录两侧连线：本器件作为 source / target 的端点信息
    const linkSpecs: any[] = [];
    for (const link of paper.model.getConnectedLinks(old)) {
      const s = link.get('source'), t = link.get('target');
      const isSrc = s?.id === old.id;
      const other = isSrc ? t : s;
      linkSpecs.push({
        isSrc, otherId: other?.id, otherPort: other?.port,
        port: (isSrc ? s : t)?.port,
        netname: link.get('netname'), vertices: link.get('vertices'),
      });
    }
    const pos = old.get('position') || { x: 0, y: 0 };
    const snapshot = {
      id: old.id, angle: old.get('angle'), label: old.get('label'), net: old.get('net'),
      size: old.get('size'), mirror: old.get('mirror'),
    };
    // 先摘掉连线再删器件：Wire.remove() 会把目标端口清成 x，避免残留电平
    try { paper.model.getConnectedLinks(old).forEach((l: any) => l.remove()); } catch { /* best-effort：失败不阻断主流程 */ }
    try { old.remove(); } catch { /* best-effort：失败不阻断主流程 */ }
    const cell = spawnCell(type, pos.x, pos.y, String(snapshot.id), merged);
    if (!cell) {
      // R521（G6·失败回灌）：重建炸在 spawn（构造参数被 spawnCell 拒/类型不在注册表）——
      // 走到这里老器件**已经删了**：旧形直接 return null＝用户的器件从图上消失（菜单臂
      // 拿到 null 还照念成功 toast）。把老器件原样放回＋按 linkSpecs 接回刚摘的连线
      // （id/引用不变，图＝没下过这刀），再交 DRC 收账；⛔ commit（盘上从未有过「消失」这态）。
      try { paper.model.addCell(old); } catch { /* ignore */ }
      for (const spec of linkSpecs) {
        if (!spec.otherId || !spec.port) continue;
        let ok: boolean;
        try { ok = !!old.getPort?.(spec.port); } catch { ok = false; }
        if (!ok) continue;
        try {
          const wireArgs: any = {
            source: spec.isSrc ? { id: old.id, port: spec.port } : { id: spec.otherId, port: spec.otherPort },
            target: spec.isSrc ? { id: spec.otherId, port: spec.otherPort } : { id: old.id, port: spec.port },
            signal: 'x', netname: spec.netname,
          };
          if (spec.vertices) wireArgs.vertices = spec.vertices;
          const live = new digitaljs.cells.Wire(wireArgs);
          paper.model.addCell(live);
        } catch { /* ignore */ }
      }
      scheduleDrcRef.current();
      return null;
    }
    try {
      if (snapshot.angle) cell.set('angle', snapshot.angle);
      if (snapshot.label != null) cell.set('label', snapshot.label);
      if (snapshot.net != null) cell.set('net', snapshot.net);
    } catch { /* ignore */ }
    // 镜像随重建重挂（R100 模型级镜像：锚点/attrs/图形体＋文本回正）
    if (snapshot.mirror) { try { applyMirror(cell, paper); } catch { /* ignore */ } }
    for (const spec of linkSpecs) {
      if (!spec.otherId || !spec.port) continue;
      // 新器件上不存在该端口（例如组数变少）→ 丢弃这条线
      let ok: boolean;
      try { ok = !!cell.getPort?.(spec.port); } catch { ok = false; }
      if (!ok) continue;
      try {
        const wireArgs: any = {
          source: spec.isSrc ? { id: cell.id, port: spec.port } : { id: spec.otherId, port: spec.otherPort },
          target: spec.isSrc ? { id: spec.otherId, port: spec.otherPort } : { id: cell.id, port: spec.port },
          signal: 'x', netname: spec.netname,
        };
        if (spec.vertices) wireArgs.vertices = spec.vertices;
        const live = new digitaljs.cells.Wire(wireArgs);
        paper.model.addCell(live);
      } catch { /* ignore */ }
    }
    scheduleDrcRef.current();
    commitRef.current();
    setSelectionRef.current([cell.id]);
    return cell;
  }, [spawnCell]);

  /** 应用位宽方案：N 位总线 ↔ 若干组（每组 1/2/4/8 位） */
  const applyBusDialog = useCallback(() => {
    if (!busDlg) return;
    const n = Math.max(1, Math.floor(busTotal / Math.max(1, busGroupW)));
    const groups = Array.from({ length: n }, () => busGroupW);
    // R521（G6）：重建炸＝回灌后老器件还在（reconfigureCell 失败臂已复原图）——只关弹窗
    // 念失败，⛔ 照念成功方案（旧形不看回值）。
    const rebuilt = reconfigureCell(busDlg.cellId, { groups });
    setBusDlg(null);
    if (!rebuilt) {
      showToast(t('重建失败：器件保持原样'));
      return;
    }
    showToast(t('{kind}：{count} 组 × {width} 位 = {total} 位', { kind: busDlg.type === 'BusGroup' ? t('合线器') : t('分线器'), count: n, width: busGroupW, total: n * busGroupW }));
  }, [busDlg, busTotal, busGroupW, reconfigureCell, showToast]);

  const openMenuAt = useCallback((x: number, y: number, title: string, items: ContextMenuItem[], menuId?: string) => {
    setMenu({ x, y, title, items, menuId });
  }, []);

  // 器件右键菜单：菜单项构建整体迁至 lib/sandboxCellMenu.ts（卷三十二 瘦身第二轮，纯搬家
  // ——文案/校验/上游注释逐字保留）。这里只负责取 cell、组 ctx、拼标题、落位。
  const openCellMenu = useCallback((x: number, y: number, cellId: string) => {
    const paper = paperRef.current;
    if (!paper) return;
    const cell = paper.model.getCell(cellId);
    if (!cell) return;
    const type = String(cell.get('type') || '');
    const name = CN_NAME[type] ? t(CN_NAME[type]) : type;
    const selCount = selectionRef.current.size;
    const multi = selCount > 1 && selectionRef.current.has(cellId);
    const items = buildCellMenuItems({
      cell, cellId, type, multi, selCount, paper,
      scopeToClicked: () => { if (!multi) setSelectionRef.current([cellId]); },
      deleteSelection, copySelection, duplicateSelection, rotateSelection, flipSelection,
      alignSelection, distributeSelection, bringToFront, selectAll,
      setProp, reconfigureCell, resetIoOutput, showToast,
      ensureSimRunning, commit: () => commitRef.current(),
      openDffPorts: (id) => setDffPortsDlg(id),
      openFsm: (id) => setFsmDlg(id),
      openBusDlg: (id, t2, total, firstW) => { setBusTotal(total); setBusGroupW(firstW); setBusDlg({ cellId: id, type: t2 }); },
      openMemView: (c) => setMemViewCell(c),
      openMemPorts: (id) => setMemPortsDlg(id),
      openInner: (c) => setInnerCell(c),
      openRebind: (id, cur) => setRebindDlg({ cellId: id, cur }),
      startNoteEdit: (c) => startNoteEditRef.current?.(c, false),
      saveSubAsPart: (c, nm) => {
        let cells: any;
        try {
          const sg = c.get('subcircuitGraph');
          cells = (sg?.cells?.length) ? sg : serializeGraphCells(c.get('graph'));
        } catch { showToast(t('保存失败：内部电路无法序列化')); return; }
        if (!cells?.cells?.some((x: any) => !x.isLink)) { showToast(t('内部电路为空，无法保存')); return; }
        const r = saveGateFromCellsToFolder(nm, cells, scopeRef.current);
        refreshGates();
        showToast(t('已保存部件「{name}」为可编辑电路{extra}，可在部件面板与右键菜单中放置', { name: nm, extra: r.nested ? t('，{count} 个子部件已递归入库绑定', { count: r.nested }) : '' }));
      },
    });
    openMenuAt(x, y, multi ? `${name} +${selCount - 1}` : name, items);
  }, [alignSelection, bringToFront, copySelection, deleteSelection, distributeSelection,
      duplicateSelection, openMenuAt, rotateSelection, selectAll, setProp, showToast, refreshGates,
      ensureSimRunning, flipSelection, reconfigureCell]);

  const openLinkMenu = useCallback((x: number, y: number, linkId: string) => {
    const paper = paperRef.current;
    if (!paper) return;
    const link = paper.model.getCell(linkId);
    if (!link) return;
    openMenuAt(x, y, t('连线'), [
      { label: t('删除连线'), hint: 'Delete', danger: true, action: () => { setSelectionRef.current([linkId]); deleteSelection(); } },
      { label: t('网络名'), input: { value: String(link.get('netname') || ''), placeholder: 'net name', onCommit: (v) => {
        // R452／#221（低②）：catch ⛔ 静默吞——设置没成要出声（toast），屏幕上一颗声都没有＝哑故障。
        try { link.set('netname', v); link.label(0, { attrs: { label: { text: v } } }); }
        catch { showToast(t('网络名没设置上')); }
        commitRef.current();
      } } },
    ]);
  }, [deleteSelection, openMenuAt, showToast]);

  /** 把 cells JSON（沙盒白名单格式）以 id 重映射 + 中心平移的方式插入画布。
   *  示例插入与「粘贴复制的电路」共用（多次插入防 id 冲突）。 */
  const insertCellsAt = useCallback((cells: any[], mx: number, my: number, tag: string): boolean => {
    const paper = paperRef.current;
    const digitaljs = (window as any).digitaljs;
    if (!paper || !digitaljs || !cells.length) return false;
    // R39：插入内容里若带内嵌门快照，先递归补齐缺失部件（绑定入库，幂等）
    try { ensureDefsFromCells(cells, scopeRef.current); refreshGates(); } catch { /* ignore */ }
    // 示例 JSON 用固定 id（exA、exD0…）——同一画布插入两次会 id 冲突：
    // 器件被 addCell 静默丢弃、连线却全部建立并挂到旧器件上（单驱动混乱）。
    // 深拷贝 + 重新生成 id，并把示例中心平移到右键点击处。
    const data = JSON.parse(JSON.stringify({ cells })) as { cells: any[] };
    const nodes = data.cells.filter((c) => !c.isLink);
    if (!nodes.length) return false;
    const xs = nodes.map((c) => c.position?.x ?? 0);
    const ys = nodes.map((c) => c.position?.y ?? 0);
    const local = paper.clientToLocalPoint(mx, my);
    const dx = Math.round(local.x - (Math.min(...xs) + Math.max(...xs)) / 2);
    const dy = Math.round(local.y - (Math.min(...ys) + Math.max(...ys)) / 2);
    const idMap = new Map<string, string>();
    let seq = ++EXAMPLE_SEQ; // 每次插入一个批号，id 可预测（exA_1、exA_2…），便于定位
    // 页面重载后计数器归零，但存档里已有 exA_1 等批号 —— 必须跳过画布上已存在的
    const existing = new Set(paper.model.getCells().map((c: any) => String(c.id)));
    const nidOf = (id: string) => {
      let nid = `${id}_${seq}`;
      while (existing.has(nid)) { seq = ++EXAMPLE_SEQ; nid = `${id}_${seq}`; }
      existing.add(nid);
      return nid;
    };
    nodes.forEach((c) => {
      const nid = nidOf(String(c.id));
      idMap.set(c.id, nid);
      c.id = nid;
      c.position.x += dx;
      c.position.y += dy;
    });
    data.cells.forEach((c) => {
      if (c.isLink) { c.source.id = idMap.get(c.source.id); c.target.id = idMap.get(c.target.id); }
    });
    // id 已在上方内联重映射完毕，这里只传绑定作用域
    // F9（loomy-found 卷三）：示例是内置 JSON，丢＝数错了账——进控制台即可（⭐ 同款低噪）。
    loadCells(paper, digitaljs, JSON.stringify(data), spawnCell, wireCountRef, {
      scope: scopeRef.current,
      onLoss: (losses: LoadLoss[]) => { console.warn('[sandboxLoad] 示例插入未还原', losses); },
    });
    // 示例插入是「已有 paper 上再加一整组器件+连线」：loadCells 建线时读端口锚点，
    // 刚 addCell 的端口 DOM 可能还没完成布局，插入后整组线会偏；立即重算一次视图。
    try { paper.updateViews(); } catch { /* best effort */ }
    seedGateOutputs(digitaljs, paper); // 反馈环（T 触发器）自举，避免 x 锁定
    // 内存快照回写（数字钟示例的段码 ROM 走这里）——commit 不触发 rebuild，须显式调用
    try { restoreMemoryData(() => paperRef.current); } catch { /* best effort */ }
    try { flushStaleQueue(() => circuitRef.current); } catch { /* best effort */ }
    ensureSimRunning(); // 示例里有时钟，若引擎冻结则自动恢复，插入即可见计数翻转
    commit();
    showToast(tag);
    return true;
  }, [spawnCell, commit, showToast, ensureSimRunning, refreshGates]);

  // C1（R517）：右键空白菜单体改「ref 持本次渲染闭包」（canvasPushRef 同款形状）——
  // 原先 useCallback 的 deps 全是恒定身份 ⇒ 菜单捕获首帧闭包：三个导出口里 activeFile
  // 永远是 null（「导出网表」早退无 toast、「导出 JSON」判空永假、「导出 SVG」丢文件名）。
  // ref 每帧赋新闭包 ⇒ 菜单动作永远吃到当帧的 activeFile/handler；蹦床身份恒定 ⇒
  // 画布重建 effect 的 deps（列了 openBlankMenu）不因此翻新。
  const openBlankMenuRef = useRef<(x: number, y: number) => void>(() => {});
  openBlankMenuRef.current = (x: number, y: number) => {
    const hasClip = !!clipboardRef.current?.cells?.length;
    // 主模式「复制到沙盒」暂存的整图（App 写入 localStorage）：在任何沙盒文件里
    // 原样粘贴 —— 用户工作流：点复制按钮 → 进沙盒 → 右键粘贴（或自动打开的新文件）。
    let importClip: { cells?: any[] } | null = null;
    try {
      const raw = localStorage.getItem('verilog-viz-import-clipboard');
      if (raw) importClip = JSON.parse(raw);
    } catch { /* ignore */ }
    openMenuAt(x, y, t('画布'), [
      {
        label: t('放置部件'), id: 'place-part', hint: '▶', action: () => {
          // 延后一帧：ContextMenu 点击项后会立即 onClose()，同步 setMenu 会被它覆盖掉，
          // 所以放到下一个宏任务里再打开二级菜单。
          // 问题 4/5：两级分组导航（分组 → 组内部件），并纳入「自定义门」组。
          setTimeout(() => {
            const goto = (title: string, items: ContextMenuItem[]) =>
              setTimeout(() => openMenuAt(x, y, title, items), 0);
            const backItem: ContextMenuItem = { label: t('放置部件'), id: 'place-part', action: () => goto(t('放置部件'), catItems) };
            const catItems: ContextMenuItem[] = PALETTE.map((g) => ({
              label: t(g.group), id: 'part-cat-' + g.key, hint: '▶',
              action: () => goto(g.group, [
                backItem,
                { label: '---' },
                ...g.items.map((it) => ({
                  label: it.label ? t(it.label) : (CN_NAME[it.type] ? t(CN_NAME[it.type]) : it.type),
                  id: 'part-place-' + it.type,
                  hint: it.type,
                  action: () => placeAt(it, x, y),
                })),
              ]),
            }));
            if (gatesRef.current.length) {
              catItems.push({
                label: t('自定义门'), id: 'part-cat-gates-custom', hint: '▶',
                action: () => goto(t('自定义门'), [
                  backItem,
                  { label: '---' },
                  ...gatesRef.current.map((g) => ({ label: g.name, hint: t('自定义'), action: () => placeCustomGateAt(g, { x, y }) })),
                ]),
              });
            }
            openMenuAt(x, y, t('放置部件'), catItems);
          }, 0);
        },
      },
      {
        label: t('插入示例'), id: 'insert-example', hint: '▶', action: () => {
          setTimeout(() => {
            openMenuAt(x, y, t('插入示例'), SANDBOX_EXAMPLES.map((e) => ({
              label: e.name,
              action: () => { insertCellsAt(e.cells, x, y, t('已插入示例：{name}', { name: t(e.name) })); setTimeout(() => zoomToFit(), 60); },
            })));
          }, 0);
        },
      },
      ...(importClip && importClip.cells && importClip.cells.length ? [{
        label: t('粘贴复制的电路'), id: 'paste-circuit', hint: t('复制到沙盒'), action: () => {
          const cells = importClip!.cells as any[];
          // R37：粘贴前先按内嵌快照补齐缺失的门定义（递归入库绑定），
          // 之后 loadCells / 持久化剥离都能走绑定路径；作用域与 insertCellsAt/import/move
          // 一致（当前文件夹），避免补出的部件定义落到根作用域造成遮蔽翻面
          try { ensureDefsFromCells(cells, scopeRef.current); refreshGates(); } catch { /* ignore */ }
          insertCellsAt(cells, x, y, t('已粘贴复制的电路'));
          try { localStorage.removeItem('verilog-viz-import-clipboard'); } catch { /* ignore */ }
          setTimeout(() => zoomToFit(), 80);
        },
      }] : []),
      { label: t('粘贴'), id: 'paste', hint: 'Ctrl+V', disabled: !hasClip, action: pasteClipboard },
      { label: t('全选'), hint: 'Ctrl+A', action: selectAll },
      { label: '---' },
      { label: t('撤销'), hint: 'Ctrl+Z', action: undo },
      { label: t('重做'), hint: 'Ctrl+Shift+Z', action: redo },
      { label: '---' },
      { label: t('放大'), hint: 'Ctrl+滚轮', action: () => zoomBy(1.2) },
      { label: t('缩小'), action: () => zoomBy(1 / 1.2) },
      { label: t('适应窗口'), hint: 'Shift+F', action: zoomToFit },
      { label: t('重置缩放'), hint: 'Ctrl+0', action: resetView },
      { label: '---' },
      // 导出：与编译模式同一组词、同样落在画布右键菜单里（动作仍走左栏那三个
      // 处理函数，不另开一份实现）
      { label: t('导出 SVG'), id: 'export-svg', action: () => handleExportSvg() },
      { label: t('导出综合网表 (.v)'), id: 'export-netlist', action: () => handleExportNetlist() },
      { label: t('导出 JSON'), id: 'export-json', action: () => { if (activeFile) handleExportDjs(activeFile); } },
      { label: '---' },
      { label: t('清除选择'), action: () => setSelectionRef.current([]) },
    ], 'canvas');
  };
  // 稳定蹦床：画布重建 effect 的 deps（列了 openBlankMenu）身份恒定，实际派发走 ref
  // （每次渲染的新闭包）——gates 经 gatesRef.current 读取的纪律不变（见 gatesRef 注释）。
  const openBlankMenu = useCallback((x: number, y: number) => openBlankMenuRef.current(x, y), []);

  useEffect(() => {
    // 文档模式：没有沙盒文件系统——不做旧档迁移、不读文件列表（部件走 partFileSource）
    if (docRef.current) { refreshGates(); return; }
    // R37 迁移：旧 GATES_KEY 门存档 + 存量文件内嵌 subcircuitGraph →
    // 门定义文件（kind:'gate'）+ 绑定剥离。一次性、幂等。
    try {
      const moved = migrateLegacy();
      if (moved) { refreshList(); refreshFolders(); }
      refreshGates();
    } catch { /* ignore */ }
    refreshList();
    refreshGates();
    refreshFolders();
    const activeId = sandboxStore.getActiveId();
    if (activeId) {
      const f = sandboxStore.get(activeId);
      if (f) setActiveFile(f);
    }
  }, [refreshList, refreshGates, refreshFolders]);

  // R160（问题S）：部件源换代（宿主推 siblings / bindingsChanged）→ 重取 gates 清单
  useEffect(() => {
    if (gatesEpoch === undefined) return;
    refreshGates();
  }, [gatesEpoch, refreshGates]);

  // (Grid) Repaint the mesh on theme / settings change WITHOUT rebuilding the paper.
  useEffect(() => {
    const root = wrapperRef.current;
    if (!root) return;
    const gridColor = theme === 'dark' ? '#2b3140' : '#c9d2e0';
    root.style.backgroundColor = 'var(--canvas-bg)';
    root.querySelectorAll('[data-sandbox-grid]').forEach((el) => {
      const d = el as HTMLElement;
      d.style.display = settings.showGrid ? 'block' : 'none';
      d.style.backgroundColor = 'var(--canvas-bg)';
      d.style.backgroundImage =
        `linear-gradient(to right, ${gridColor} 1px, transparent 1px), ` +
        `linear-gradient(to bottom, ${gridColor} 1px, transparent 1px)`;
      d.style.backgroundSize = `${gridSize}px ${gridSize}px`;
    });
  }, [theme, activeFile?.id, resetNonce, gridSize, settings.showGrid]);

  // Apply wire-routing style without rebuilding the circuit.
  useEffect(() => {
    const paper = paperRef.current;
    if (!paper) return;
    try {
      applyWireStyle(paper, settings.wireStyle);
    } catch { /* ignore */ }
  }, [settings.wireStyle, activeFile?.id, resetNonce]);

  // 仿真步进间隔（波形调试速度）：与编译模式 SPEED 滑条同一量纲（5–200ms）。
  // ⚠ 上游的 setInterval 只在 start() 里读一次 _interval_ms ⇒ 运行中改档必须重起表，
  //   否则滑条只是把数字改了（r62 实测：5ms 档与 200ms 档的翻转次数几乎一样）。
  useEffect(() => {
    const c = circuitRef.current;
    if (!c) return;
      setSimInterval(c, settings.simSpeedMs, false, simDevCount());   // R475：大电路步长下限钳（实测口径住 simClock）
  }, [settings.simSpeedMs, activeFile?.id, resetNonce]);

  // (Re)build paper when active file changes
  useEffect(() => {
    if (!activeFile || !engineReady) return;   // R403：引擎没到＝不建纸（就绪后本 effect 重跑）
    const root = wrapperRef.current;
    if (!root) return;
    const digitaljs = (window as any).digitaljs;
    // 注释 cell/View 幂等注册（Gate.define + cells 命名空间注入，见 annotationCell.ts）
    try { registerAnnotation(digitaljs); } catch { /* 注释功能降级，不影响画布 */ }
    // T1（卷四在册）：鼠标会话（拖线/批量拖拽/框选）的 document 级监听由会话内
    // onUp 自摘——若拖到一半 effect 被重建（切档/reset/在途依赖变化），闭包里的
    // onMove/onUp 不在旧 cleanup 清单上，孤儿监听会对已销毁的 paper 继续计算。
    // 注册表让 effect 销毁时能兜底摘除全部在途会话（removeEventListener 幂等，重复调无害）。
    const activeSessions: Array<() => void> = [];

    root.querySelectorAll('[data-sandbox-grid], [data-sandbox-paper-host], [data-sandbox-marquee]')
      .forEach(el => el.remove());

    if (circuitRef.current) {
      try { circuitRef.current.stop(); } catch { /* best-effort：失败不阻断主流程 */ }
      paperRef.current?.remove();
    }

    const circuit = new digitaljs.Circuit({ devices: {}, connectors: [], subcircuits: {} }, { layoutEngine: false });
    circuitRef.current = circuit;
    const gridColor = theme === 'dark' ? '#2b3140' : '#c9d2e0';
    const gridLayer = document.createElement('div');
    gridLayer.setAttribute('data-sandbox-grid', '');
    gridLayer.style.position = 'absolute';
    gridLayer.style.inset = '0';
    gridLayer.style.zIndex = '0';
    gridLayer.style.pointerEvents = 'none';
    gridLayer.style.display = settings.showGrid ? 'block' : 'none';
    gridLayer.style.backgroundColor = 'var(--canvas-bg)';
    gridLayer.style.backgroundImage =
      `linear-gradient(to right, ${gridColor} 1px, transparent 1px), ` +
      `linear-gradient(to bottom, ${gridColor} 1px, transparent 1px)`;
    gridLayer.style.backgroundSize = `${gridSize}px ${gridSize}px`;
    root.appendChild(gridLayer);

    const host = document.createElement('div');
    host.setAttribute('data-sandbox-paper-host', '');
    host.style.position = 'absolute';
    host.style.inset = '0';
    host.style.zIndex = '1';
    root.appendChild(host);
    const paper = circuit.displayOn(host);
    paperRef.current = paper;
    // 先给出真实画布尺寸，再 loadCells：此前 resize() 在本 effect 末尾才调用，
    // 开档时连线早就在 0×0（或默认尺寸）的 paper 里建完，defaultAnchor 读端口
    // getBoundingClientRect 只能拿到未布局坐标 ⇒ 整组连线偏到端口外，点一下/缩放
    // 触发 JointJS 重算才回正。尺寸先落、装载后再 updateViews，两头都堵。
    const syncPaperSize = () => {
      const parent = root.parentElement;
      if (!parent) return;
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      if (w > 0 && h > 0) paper.setDimensions(w, h);
    };
    syncPaperSize();
    (window as any).__sandboxPaper = paper;
    (window as any).__sandboxCircuit = circuit;
    // 后续共享协议只消费此调用面；生命周期与当前 paper/circuit 严格同源。
    (window as any).__sandboxSimObservation = simObservation;
    // R113：选区的 DEV 只读钩子。r113 闸门要断言「框选真的选中 ≥2 颗」——
    // 没有它就只能靠坐标断言碰运气，空选区时 flipSelection 直接 return 会伪装成通过。
    (window as any).__sandboxSelection = () => [...selectionRef.current];
    (window as any).__sandboxExport = {
      svgString: () => exportSvgString(paperRef.current),
      netlistString: (name = 'sandbox_circuit') => {
        const p = paperRef.current;
        if (!p) return '';
        try { return generateVerilog(p, name); } catch { return ''; }
      },
    };
    // 部件搜索源（Ctrl+F 时本格 PartSearchDialog 就近现取——⑫ R466 本格自管）：
    // 挂 partSourceRef、随画布销毁同源清空，不许留着指向已销毁 paper 的句柄。
    // ⛔ partSearchRegistry.register：全局单例「最后注册者赢」，沙盒与编译画布并存时
    // 谁后挂载谁顶掉对方＝跨格搜错 paper（单例覆盖制——注册端在这颗文件摘除，
    // 全局总线归编译模式 Canvas.tsx/CanvasApp 一族自用）。
    const partSource = {
      list: (q: string) => collectPartHits(paper.model.getCells(), q),
      locate: (id: string): boolean => {
        const cell = paper.model.getCell(id);
        if (!cell || (typeof cell.isLink === 'function' && cell.isLink())) return false;
        setSelectionRef.current([id]);
        const pos = (cell as any).position?.();
        if (pos) paper.scroller?.center?.(pos.x, pos.y);
        return true;
      },
    };
    partSourceRef.current = partSource;
    (window as any).__sandboxGates = {
      list: () => customGateStore.list(),
      place: (id: string) => { const g = customGateStore.get(id); if (g) placeCustomGate(g); },
      saveCurrentAs: (name: string) => {
        const p = paperRef.current;
        if (!p) return false;
        const cells = p.model.getCells();
        if (!cells.some((c: any) => c.get('type') === 'Input') || !cells.some((c: any) => c.get('type') === 'Output')) return false;
        savePartFile(name, serializePaper(p), scopeRef.current);
        refreshGates();
        return true;
      },
    };
    paper.options.interactive = false;
    paper.options.async = false;
    try {
      const u = (paper as any)._updates;
      if (u && u.id) { const fid = u.id; u.id = 0; cancelAnimationFrame(fid); }
      paper.updateViews();
    } catch { /* best effort */ }
    applyWireStyle(paper, settings.wireStyle);
    paper.off('render:done');
    paper.scale(1);
    paper.translate(0, 0);

    // Anchor wires on the port magnet CIRCLE, not the port group (whose bbox also covers the
    // stub wire) — otherwise every endpoint lands ~11px away from the dot the user sees.
    paper.options.defaultAnchor = function (view: any, magnet: any) {
      try {
        let el = magnet;
        if (el && String(el.tagName || '').toLowerCase() !== 'circle') {
          const c = el.querySelector && el.querySelector('circle.port, circle');
          if (c) el = c;
        }
        // 优先用 SVG 自身的 bbox + screen CTM 求端口中心：这条链不依赖 DOM 是否已经
        // 完成布局，也不会把 paper 的缩放/平移读成屏幕坐标。原来的
        // getBoundingClientRect 在 paper 尺寸未落、端口尚未布局时会拿到过期/全 0
        // 的矩形，连线就整体偏。getScreenCTM 给的是视口坐标，必须再经
        // clientToLocalPoint 反算回 paper 本地坐标（getCTM 会停在 SVG 视口，
        // 直接返回会把 paper 的缩放/平移重复算一次，连线飞出画布）。
        if (el && typeof el.getBBox === 'function' && typeof el.getScreenCTM === 'function') {
          const b = el.getBBox();
          if (b && (b.width || b.height)) {
            const ctm = el.getScreenCTM();
            const svg = paper.svg;
            if (ctm && svg && typeof svg.createSVGPoint === 'function') {
              const p = svg.createSVGPoint();
              p.x = b.x + b.width / 2;
              p.y = b.y + b.height / 2;
              const q = p.matrixTransform(ctm);
              if (Number.isFinite(q.x) && Number.isFinite(q.y)) {
                return paper.clientToLocalPoint(q.x, q.y);
              }
            }
          }
        }
        if (el && typeof el.getBoundingClientRect === 'function') {
          const r = el.getBoundingClientRect();
          if (r.width || r.height) {
            return paper.clientToLocalPoint(r.left + r.width / 2, r.top + r.height / 2);
          }
        }
      } catch { /* fall through */ }
      return view.model.getBBox().center();
    };

    // 现读那颗 store（⛔ 用 React 那份 `settings` 闭包）：建树这一次必须吃"此刻已落店的档"，
    // 否则宿主配置在 render 之后才到，这里就按默认档把仿真起了（X25，见下面 simDecisionSeqRef）。
    // UI-63：只在这里定“该不该起”，真正 start 挪到 loadCells 之后——此前 paper 还是空图，
    // simDevCount()=0，大电路步长钳制读到假尺寸。
    const shouldAutoStart = settingsStore.getSandboxSettings().autoStartSim && runningRef.current;
    if (!shouldAutoStart) {
      // 如实反映引擎状态：autoStartSim 关闭（或用户曾暂停）时电路并没有启动。
      // 若不纠正，runningRef 会一直是 true —— 界面显示「暂停」、ensureSimRunning
      // 误判为已在运行，用户面对一个冻结的电路，看起来就像所有逻辑门都坏了。
      runningRef.current = false;
      setRunning(false);
    }
    // 记下这次决定吃的是第几份宿主配置（0＝从没落过店，用的默认档）——晚到的那一份由下面
    // X25 那颗 effect 补做，⛔ 让"配置到得比建树晚"把用户的开关吞掉。
    // 换了一张画布＝用户在这张画布上的表态也一并清零（新画布重新按配置起仿）。
    simDecisionSeqRef.current = settingsStore.getHostConfigSeq();
    simManualToggleRef.current = false;
    try { restoreMemoryData(() => paperRef.current); } catch { /* best effort */ }
    try { flushStaleQueue(() => circuitRef.current); } catch { /* best effort */ }

    const viewOf = (id: string) => {
      const c = paper.model.getCell(id);
      return c ? c.findView(paper) : null;
    };
    const mark = (id: string, on: boolean) => {
      const v = viewOf(id);
      v?.el?.classList?.[on ? 'add' : 'remove']('sm-selected');
    };
    const setSelection = (ids: string[]) => {
      const next = new Set(ids.filter(Boolean));
      selectionRef.current.forEach(id => { if (!next.has(id)) mark(id, false); });
      selectionRef.current = next;
      next.forEach(id => mark(id, true));
      forceUpdate(n => n + 1);
    };
    setSelectionRef.current = setSelection;
    commitRef.current = commit;
    (window as any).__sandboxSelection = () => [...selectionRef.current];
    // R468：undo 栈只读调试钩（r18[8] 闸取证用——栈长/指针/顶快照指纹；带 i＝取第 i 帧
    // 原文供 diff，⛔ 供写入口）。
    (window as any).__sandboxHistory = (i?: number) => {
      const h = historyRef.current;
      if (typeof i === 'number') return h.stack[i] ?? null;
      return { len: h.stack.length, idx: h.idx, top: (h.stack[h.idx] || '').length };
    };

    // ---- design-rule check (illegal connections) ----
    // 规则本体在 lib/sandboxDrc.ts（runCanvasDrc：读模型出 issues + 刷 sm-illegal 高亮）；
    // 这里只保留 drcIssues 闭包、__sandboxDrc QC 钩子与 React 状态。
    let drcIssues: DrcIssue[] = [];
    (window as any).__sandboxDrc = () => drcIssues;
    // 显式「运行 DRC」的执行计数（只数手动运行，自动防抖⛔ 计入）：真机闸据此证明本轮真跑过。
    (window as any).__sandboxDrcRuns = (window as any).__sandboxDrcRuns ?? 0;
    let drcTimer: any = null;
    const runDrc = () => {
      const issues = runCanvasDrc(paper);
      drcIssues = issues;
      setDrc(issues);
      return issues;
    };
    const scheduleDrc = () => {
      if (drcTimer) clearTimeout(drcTimer);
      drcTimer = setTimeout(() => { drcTimer = null; runDrc(); }, 120);
    };
    scheduleDrcRef.current = scheduleDrc;
    runDrcRef.current = runDrc;

    // 连线落点即时校验：规则本体在 lib/sandboxDrc.ts（与 runCanvasDrc 同一套判定的单条版）
    const validateConnection = (srcId: string, srcPort: string, tgtId: string, tgtPort: string, ignoreId?: string) =>
      validateConnectionEnds(paper, srcId, srcPort, tgtId, tgtPort, ignoreId);

    const portBitsOf = (cell: any, port: string) => {
      const b = cell?.getPort?.(port)?.bits;
      if (typeof b === 'number') return b;
      const n = Number(b?.in ?? b?.out ?? b);
      return Number.isFinite(n) && n > 0 ? n : 1;
    };

    /**
     * 端口刚被上游"无差别清成 x"时，把**还活着的那根驱动线**的当前值重播回去。
     *
     * 上游 `Wire`（bundle @2285659）有两处这样的动作：
     *   `remove(){ …n._clearInput(t.port) }`                       —— 摘线
     *   `_changeTarget(t){ …播新端口；再 graph.getCell(previous.id)._clearInput(previous.port) }` —— 挪线
     * 两处都**不看那个端口是不是另有驱动线**。而我们的拖线交互恰好反复触发它们：
     *  · 中途磁吸每次重新吸附，上一次吸上的那个口就被抹一次；
     *  · 「按了一下没连成」的临时线丢弃 = remove；
     *  · finalizeWire 收尾把 target 再设一遍时，上一个 == 这一个，等于自己抹自己。
     * r72 的栈读数把这条链拍死了：`gt.in1 0011 → 0010 → xxxx`，最后一步走的是 `_clearInput`，
     * 而被抹的那口此时另有常量在驱动 ⇒ 用户看到的是「线明明在、值却是 x，只能删了重接」。
     * 修法走上游自己的通路：`_changeSignal(signal)` 不比旧值，直接 `_propagateSignal → _setInput`。
     */
    const reseedPortFromDriver = (cellId: any, port: string | undefined) => {
      if (!cellId || !port) return;
      const live = paper.model.getLinks().find((l: any) => {
        const lt = l.get('target');
        return lt && String(lt.id) === String(cellId) && lt.port === port;
      });
      if (!live) return;                              // 本来就没驱动：留 x 是对的，不替用户编值
      try { if (typeof live._changeSignal === 'function') live._changeSignal(live.get('signal')); } catch { /* 推不回去也别抛 */ }
    };

    /** 摘掉一根没接成的临时线，并把上游顺手清掉的端口值推回去（见 reseedPortFromDriver） */
    const dropTempWire = (tempLink: any) => {
      const t = tempLink?.get?.('target');
      try { tempLink?.remove?.(); } catch { /* 已经不在图里 */ }
      if (t && t.id) reseedPortFromDriver(t.id, t.port);   // 悬空端（target 是坐标）不会被清任何端口
    };

    const finalizeWire = (tempLink: any, sId: string, sPort: string, tId: string, tPort: string) => {
      const srcCell = paper.model.getCell(sId);
      const prev = tempLink.get('target');          // 拖线中途磁吸最后吸住的那个口
      tempLink.set('bits', portBitsOf(srcCell, sPort));
      tempLink.set('source', { id: sId, port: sPort });
      tempLink.set('target', { id: tId, port: tPort });
      // 上游 `_changeTarget` 会清掉 prev 那个口 —— prev 与这一口相同就是自己抹自己，
      // 不同则是「扫过别的已驱动端口」，两种都要按各自的驱动线重播（r72 栈读数）。
      if (prev && prev.id && (String(prev.id) !== String(tId) || prev.port !== tPort)) {
        reseedPortFromDriver(prev.id, prev.port);
      }
      reseedPortFromDriver(tId, tPort);
      try { tempLink.findView(paper).el.style.pointerEvents = ''; } catch { /* ignore */ }
      ensureSimRunning();
      scheduleDrc();
      commit();
    };

    const mkWire = (a: string, ap: string, b: string, bp: string) => {
      const srcCell = paper.model.getCell(a);
      const w = new digitaljs.cells.Wire({
        source: { id: a, port: ap }, target: { id: b, port: bp },
        signal: 'x', bits: portBitsOf(srcCell, ap), netname: `N${++wireCountRef.current}`,
      });
      paper.model.addCell(w);
      return w;
    };

    /**
     * 自动插转换器时挑一个**没被别的器件占着**的落点。
     * 原先一律放在「两端中点 +120」：同一颗源往外接几根不等宽的线时，转换器全叠在同一处
     * （r23 的现场读数：数据 Input 的中心像素上收到的是**另一颗器件**的 tspan，
     * 于是夹具点它没反应、灯也读不到写入）。叠在一起对用户同样是"位置极其混乱"。
     */
    const freeSpotNear = (x: number, y: number, w = 60, h = 32) => {
      const offs = [[0, 0], [0, 56], [72, 0], [0, -56], [-72, 0], [72, 56], [-72, 56], [72, -56]];
      for (const [dx, dy] of offs) {
        const cx = x + dx, cy = y + dy;
        const occupied = paper.model.getCells().some((c: any) => {
          try {
            if (typeof c.isLink === 'function' && c.isLink()) return false;
            const p = c.position?.() || { x: 0, y: 0 };
            const s = c.size?.() || { width: 60, height: 32 };
            return Math.abs(p.x - cx) < (s.width + w) / 2 && Math.abs(p.y - cy) < (s.height + h) / 2;
          } catch { return false; }
        });
        if (!occupied) return { x: cx, y: cy };
      }
      return { x, y };   // 实在挤不下就用原位（至少线能连上）
    };

    /**
     * 位宽不匹配时自动插入转换器：
     *   窄 → 宽：ZeroExtend（高位补 0）
     *   宽 → 窄：BusSlice 取低位 [0, tBits)
     * 多组拆分（4 位 → 两条 2 位）不是单线能表达的，走「分线器 / 合线器」的位宽方案对话框。
     */
    const connectWithAutoConvert = (sId: string, sPort: string, tId: string, tPort: string, tempLink: any) => {
      const sc = paper.model.getCell(sId);
      const tc = paper.model.getCell(tId);
      if (!sc || !tc) { dropTempWire(tempLink); return; }
      const sBits = portBitsOf(sc, sPort);
      const tBits = portBitsOf(tc, tPort);
      const sp = sc.position?.() || { x: 0, y: 0 };
      const tp = tc.position?.() || { x: 0, y: 0 };
      const mid = snapVal((sp.x + tp.x) / 2 + 120);
      const midY = snapVal((sp.y + tp.y) / 2);
      const spot = freeSpotNear(mid, midY);
      const conv = sBits < tBits
        ? spawnCell('ZeroExtend', spot.x, spot.y, undefined, { extend: { input: sBits, output: tBits } })
        : spawnCell('BusSlice', spot.x, spot.y, undefined, { slice: { first: 0, count: tBits, total: sBits } });
      if (!conv) {
        dropTempWire(tempLink);
        showToast(t('位宽不匹配（{a} vs {b}）：自动插入转换器失败', { a: sBits, b: tBits }));
        return;
      }
      dropTempWire(tempLink);
      mkWire(sId, sPort, String(conv.id), 'in');
      mkWire(String(conv.id), 'out', tId, tPort);
      showToast(t('位宽 {a} → {b}：已自动插入{kind}', { a: sBits, b: tBits, kind: sBits < tBits ? t('零扩展') : t('总线切片') }));
      ensureSimRunning();
      scheduleDrc();
      commit();
    };

    // Load cells + links
    const sourceJson = pendingResetJsonRef.current ?? activeFile.graphJson ?? null;
    pendingResetJsonRef.current = null;
    if (sourceJson && sourceJson !== JSON.stringify({ cells: [] })) {
      // F9（loomy-found 卷三·P2）：开档主路径——吞错面收口后聚合一句上屏
      // （「看着对其实丢」不再是静默病——真源字段 celltype/net 丢失＝表解/审计断链），
      // 明细进控制台；toast 在本 effect 内直调有先例（位宽转换器 :1987 同款）。
      syncPaperSize();
      try {
        loadCells(paper, digitaljs, sourceJson, spawnCell, wireCountRef, {
          scope: scopeRef.current,
          onLoss: (losses: LoadLoss[]) => {
            showToast(t('载入时 {n} 处未能还原（明细见控制台）', { n: losses.length }));
            console.warn('[sandboxLoad] 开档未还原明细', losses);
          },
        });
      } catch { /* corrupted */ }
      // 装载后强制重算所有 link 视图：端口 DOM/paper 尺寸在这一刻才最终稳定，
      // 让 defaultAnchor 重新读过端口坐标（同一帧内纠正首轮锚点）。
      try { paper.updateViews(); } catch { /* best effort */ }
    }
    // 环检测（用户报障 2026-10-11：套娃/互嵌必须看得见）：从当前画布的部件引用出发
    // 找第一条循环路径；渲染侧已有断环空壳兜底（cellsToCircuitJson __cycle），这里管提示。
    try {
      const refs = new Set<string>();
      paper.model.getCells().forEach((c: any) => {
        if (c.get('type') === 'Subcircuit' && c.get('celltype')) refs.add(String(c.get('celltype')));
      });
      let cyc: string[] | null = null;
      for (const r of refs) { const h = findPartCycle(r, scopeRef.current); if (h) { cyc = h; break; } }
      setCycleWarn(cyc);
    } catch { setCycleWarn(null); }
    // 播种：让交叉耦合的门（锁存器 / 触发器）摆脱 x 锁定，详见 seedGateOutputs
    try { seedGateOutputs(digitaljs, paper); } catch { /* best effort */ }
    // 冲刷过期传播片（loadCells 批量建线的事件可能排到已消费的 tick 上）——
    // 不冲刷则 BusGroup 等多输入器件的 operation 永不执行，输出恒 x
    try { flushStaleQueue(() => circuitRef.current); } catch { /* best effort */ }
    // 内存快照回写：必须在此处（loadCells 之后）——restore 的 effect 早于本 effect 执行时
    // memdataInit 还未恢复到 cell。带重试机制，engine prepare 晚于本点也能写上。
    try { restoreMemoryData(() => paperRef.current); } catch { /* best effort */ }
    try { flushStaleQueue(() => circuitRef.current); } catch { /* best effort */ }
    // UI-63：图已装载（器件数可现读）才自动起仿——步长按真实规模钳，不再拿空图的 0。
    if (shouldAutoStart) {
      try { startSimClamped(circuit); } catch { /* 引擎内部状态不允许时保持现状 */ }
    }
    historyRef.current = { stack: [JSON.stringify(serializePaper(paper))], idx: 0 };
    if (docRef.current && paper.model.getCells().length > 0) setDocEmptyGuideHiddenFor(docRef.current.name);
    scheduleDrc();

    // 展开自定义门内部电路
    // digitaljs 自身也监听 open:subcircuit，并往 <body> 直接插一个它自己的裸弹窗
    // （无样式、位置与内容都不对）。这正是「展开图出现两个、其中一个是错的」的原因：
    // 先 off 掉 digitaljs 自带的处理器，再挂我们自己的统一模态框。
    paper.off('open:subcircuit');
    paper.on('open:subcircuit', (model: any) => setInnerCell(model));

    // 放大镜最可靠的入口：直接在 document 上捕获 a.zoom 的原生 click。
    // jointjs 对该点击的路由不稳定（有时是 cell:pointerdown、有时被判成 blank），
    // 而原生 click 一定能到达（Button/Input 的点击切换都是这么生效的）。
    // 放大镜是 foreignObject 里的 <a class="zoom">🔍</a>：浏览器命中测试解析不到它
    // （elementFromPoint 和 click 的 target 都只给到外层 <svg>），所以任何基于
    // target/closest 的方案都不可靠。这里在 document 捕获阶段用「点击坐标 vs a.zoom 矩形」
    // 做几何判定，既不依赖 jointjs 路由，也不依赖命中测试。
    const hitZoom = (clientX: number, clientY: number) => {
      for (const sc of paper.model.getCells()) {
        if (sc.get('type') !== 'Subcircuit') continue;
        const sv = sc.findView(paper);
        const za = sv?.el?.querySelector?.('a.zoom');
        if (!za || typeof za.getBoundingClientRect !== 'function') continue;
        const r = za.getBoundingClientRect();
        if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) return sc;
      }
      return null;
    };
    const onDocZoomDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const sc = hitZoom(e.clientX, e.clientY);
      if (!sc) return;
      e.stopPropagation();
      e.preventDefault();
      setInnerCell(sc);
    };
    document.addEventListener('mousedown', onDocZoomDown, true);

    // ---- 注释便签（用户裁决 2026-10-10）：双击空白创建并立即进入输入态 ----
    // ⚠ joint 4.1 的事件名是 blank:pointerdblclick（joint.d.ts:2087）——不是 blank:dblclick
    //   （那颗监听器挂上去永远不响，r121 闸门首跑 0/2 抓出来的）。
    paper.on('blank:pointerdblclick', (evt: any, x: number, y: number) => {
      if (evt.button !== 0) return;
      const cell = makeAnnotationCell(digitaljs, snapVal(x - NOTE_DEFAULT_W / 2), snapVal(y - NOTE_DEFAULT_H / 2));
      if (!cell) { showToast(t('注释功能不可用（digitaljs 命名空间缺失）')); return; }
      paper.model.addCell(cell);
      startNoteEditRef.current?.(cell, true);
    });
    // 手柄缩放结束 → 入历史
    paper.on('annotation:resized', () => { commit(); scheduleDrc(); });

    // Box (rubber-band) selection on blank canvas drag
    paper.on('blank:pointerdown', (evt: any) => {
      if (evt.button === 2) return;
      // 起手磁吸（补充）：端口圆点只有几像素，点在它旁边几像素处常常落在器件之外，
      // 此时 joint 走的是 blank 而不是 cell:pointerdown —— 以前这种情况根本拉不出线。
      // 这里按距离找最近的端口，命中就从该端口起线（半径 16px 屏幕像素）。
      if (evt.clientX != null) {
        const dots = collectPortDots(paper);
        const near = nearestPortDot(paper, dots, evt.clientX, evt.clientY, 16);
        if (near) {
          const cell = paper.model.getCell(near.cellId);
          if (cell && wireDragStarterRef.current) {
            try { evt.stopPropagation?.(); evt.preventDefault?.(); } catch { /* ignore */ }
            wireDragStarterRef.current(cell, near.portId, evt);
            return;
          }
        }
      }
      // 放大镜有时会被命中测试判成「点在 svg 上」，从而走进 blank 而不是 cell:pointerdown。
      // 这里用同样的几何判定兜底，保证点放大镜一定能展开。
      if (evt.clientX != null) {
        for (const sc of paper.model.getCells()) {
          if (sc.get('type') !== 'Subcircuit') continue;
          const sv = sc.findView(paper);
          const za = sv?.el?.querySelector?.('a.zoom');
          if (!za || typeof za.getBoundingClientRect !== 'function') continue;
          const zr = za.getBoundingClientRect();
          if (evt.clientX >= zr.left && evt.clientX <= zr.right
              && evt.clientY >= zr.top && evt.clientY <= zr.bottom) {
            setInnerCell(sc);
            return;
          }
        }
      }
      setSelection([]);
      if (evt.button !== 0) return;
      const start = { x: evt.clientX, y: evt.clientY };
      const hostRect = root.getBoundingClientRect();
      const marquee = document.createElement('div');
      marquee.setAttribute('data-sandbox-marquee', '');
      marquee.style.position = 'absolute';
      marquee.style.zIndex = '3';
      marquee.style.pointerEvents = 'none';
      marquee.style.border = '1px dashed var(--accent)';
      marquee.style.background = 'color-mix(in srgb, var(--accent) 10%, transparent)';
      marquee.style.borderRadius = '2px';
      root.appendChild(marquee);
      let moved = false;
      const paint = (a: { x: number, y: number }, b: { x: number, y: number }) => {
        marquee.style.left = `${Math.min(a.x, b.x) - hostRect.left}px`;
        marquee.style.top = `${Math.min(a.y, b.y) - hostRect.top}px`;
        marquee.style.width = `${Math.abs(a.x - b.x)}px`;
        marquee.style.height = `${Math.abs(a.y - b.y)}px`;
      };
      paint(start, start);
      const onMove = (e: MouseEvent) => {
        if (Math.abs(e.clientX - start.x) + Math.abs(e.clientY - start.y) > 3) moved = true;
        paint(start, { x: e.clientX, y: e.clientY });
      };
      const onUp = (e: MouseEvent) => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        marquee.remove();
        if (!moved) return;
        const p1 = paper.clientToLocalPoint(start.x, start.y);
        const p2 = paper.clientToLocalPoint(e.clientX, e.clientY);
        const box = {
          x: Math.min(p1.x, p2.x), y: Math.min(p1.y, p2.y),
          width: Math.abs(p1.x - p2.x), height: Math.abs(p1.y - p2.y),
        };
        const hits = paper.model.getCells()
          .filter((c: any) => !c.isLink())
          .filter((c: any) => {
            const b = c.getBBox();
            return !(b.x + b.width < box.x || b.x > box.x + box.width ||
                     b.y + b.height < box.y || b.y > box.y + box.height);
          })
          .map((c: any) => c.id);
        setSelection(hits);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
      activeSessions.push(() => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        try { marquee.remove(); } catch { /* 已摘 */ }
      });
    });

    paper.on('link:pointerdown', (linkView: any, evt: any) => {
      if (evt.button !== 0) return;
      evt.stopPropagation();
      const id = linkView.model.id;
      const additive = evt.shiftKey || evt.ctrlKey || evt.metaKey;
      let ids: string[];
      if (additive) {
        const cur = new Set(selectionRef.current);
        cur.has(id) ? cur.delete(id) : cur.add(id);
        ids = [...cur];
      } else ids = [id];
      setSelection(ids);
    });

    // Double-click a custom gate to inspect its inner circuit. jointjs' `cell:pointerdblclick`
    // never arrives because our pointerdown handler calls preventDefault(), so detect it here.
    let lastClickId: string | null = null;
    let lastClickAt = 0;

    // 起线逻辑（磁吸 + 位宽自动转换）抽成函数并缓存到 ref：
    // 「空白区靠近端口按下」也要能起线（端口圆点只有几像素，精准对准很难受）
    const startWireDrag = (sourceCell: any, sourcePort: string, evt: any) => {
      evt.stopPropagation?.();
      evt.preventDefault?.();
      if (!sourcePort) return;
      // Dragging may start from an INPUT port too (reverse wiring). A digitaljs Wire
      // always stores (source=out, target=in), so the loose end of the temp wire must be
      // placed on the side matching the port we grabbed — otherwise `_changeSource` reads
      // a non-existent output signal and the wire dies immediately.
      const srcPortObj = sourceCell.getPort?.(sourcePort);
      const startIsInput = srcPortObj?.dir === 'in';
      const startLocal = paper.clientToLocalPoint(evt.clientX, evt.clientY);
      const tempArgs: any = startIsInput
        ? { source: { x: startLocal.x, y: startLocal.y }, target: { id: sourceCell.id, port: sourcePort }, signal: 'x' }
        : { source: { id: sourceCell.id, port: sourcePort }, target: { x: startLocal.x, y: startLocal.y }, signal: 'x' };
      // 线宽必须跟住源端口：Wire 默认 bits=1，多位信号（常量/运算器/数码管）会在线上
      // 被截坏 —— 实测加法器输入变成空向量、输出退化为 1 位 0。
      tempArgs.bits = portBitsOf(sourceCell, sourcePort);
      tempArgs.netname = `N${++wireCountRef.current}`;
      const tempLink = new digitaljs.cells.Wire(tempArgs);
      paper.model.addCell(tempLink);
      tempLink.findView(paper).el.style.pointerEvents = 'none';
      // 磁吸：落点端在 SNAP_PX 内自动吸附到最近的同向端口（起线时缓存端口坐标，
      // 拖拽过程中器件不动，无需每次重算）
      const dots = collectPortDots(paper);
      const SNAP_PX = 26;
      let snapped: any = null;
      let snappedBody: any = null;
      const clearSnapMark = () => {
        try { snappedBody?.classList?.remove('sm-port-snap'); } catch { /* ignore */ }
        snappedBody = null;
      };
      const markSnap = (body: any) => {
        clearSnapMark();
        snappedBody = body;
        try { body?.classList?.add('sm-port-snap'); } catch { /* ignore */ }
      };
      const onMove = (e: MouseEvent) => {
        const snap = nearestPortDot(paper, dots, e.clientX, e.clientY, SNAP_PX,
          (d) => d.cellId !== String(sourceCell.id) && (startIsInput ? d.dir === 'out' : d.dir === 'in'));
        // 每次换 target 之前先记住"现在挂在哪个口上"：上游 `_changeTarget` 会把上一个口
        // `_clearInput` 掉（r73 栈读数：`_changeTarget → _clearInput → _setInput(x)`），
        // 而**不管那个口是不是另有驱动线** —— 吸到别的口、还是退回悬空，都会抹一次。
        const prevTarget = startIsInput ? null : tempLink.get('target');
        if (snap) {
          snapped = snap;
          markSnap(snap.body);
          const end = { id: snap.cellId, port: snap.portId };
          if (startIsInput) tempLink.set('source', end);
          else tempLink.set('target', end);
        } else {
          snapped = null;
          clearSnapMark();
          const p = paper.clientToLocalPoint(e.clientX, e.clientY);
          if (startIsInput) tempLink.set('source', { x: p.x, y: p.y });
          else tempLink.set('target', { x: p.x, y: p.y });
        }
        if (prevTarget && prevTarget.id && prevTarget.port) {
          const nt = tempLink.get('target');
          if (!nt || String(nt.id) !== String(prevTarget.id) || nt.port !== prevTarget.port) {
            reseedPortFromDriver(prevTarget.id, prevTarget.port);
          }
        }
      };
      const onUp = (e: MouseEvent) => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        clearSnapMark();
        // 优先用磁吸命中的端口；没吸上再退回 DOM 命中测试（精确落在圆点上的情况）
        let targetId: string | null = snapped?.cellId ?? null;
        let targetPort: string | null = snapped?.portId ?? null;
        if (!targetId) {
          const el = document.elementFromPoint(e.clientX, e.clientY);
          const targetMagnet = el?.closest?.('[magnet]');
          const tMagnetVal = targetMagnet?.getAttribute('magnet');
          if (targetMagnet && tMagnetVal && tMagnetVal !== 'false') {
            targetPort = targetMagnet.closest('.joint-port-body')?.getAttribute('port') ?? null;
            targetId = targetMagnet.closest('[model-id]')?.getAttribute('model-id') ?? null;
          }
        }
        if (targetId && targetId !== String(sourceCell.id) && targetPort) {
          // Grabbing from an input means the OTHER end is the driver.
          let sId = String(sourceCell.id), sPort = sourcePort, tId = targetId, tPort = targetPort;
          if (startIsInput) { sId = targetId; sPort = targetPort; tId = String(sourceCell.id); tPort = sourcePort; }
          const err = validateConnection(sId, sPort, tId, tPort, tempLink.id);
          // 位宽不一致不再直接拒绝 —— 自动插入转换器（窄→宽零扩展，宽→窄取低位切片）
          if (err && /位宽不匹配/.test(err)) {
            connectWithAutoConvert(sId, sPort, tId, tPort, tempLink);
            return;
          }
          if (err) {
            dropTempWire(tempLink);
            showToast(t('连接被拒绝：{err}', { err }));
            return;
          }
          // 最终源端确定后（反向起线时源在另一端），按真实源端口重设线宽
          finalizeWire(tempLink, sId, sPort, tId, tPort);
          return;
        }
        // 「按一下就取消」是最常见的落点：想点选器件，却落在端口 14 px 起手吸附区里，
        // 于是起了一根没连成的线。上游 remove() 会把它挂过的输入端口清成 x，
        // dropTempWire 负责把幸存驱动线的值推回去（见其注释）。
        dropTempWire(tempLink);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
      activeSessions.push(() => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        try { dropTempWire(tempLink); } catch { /* 会话已被 onUp 收走 */ }
      });
    };
    wireDragStarterRef.current = startWireDrag;
    paper.on('cell:pointerdown', (cellView: any, evt: any) => {
      if (evt.button !== 0) return;
      if (typeof cellView.model.isLink === 'function' && cellView.model.isLink()) return;
      const magnet = evt.target?.closest?.('[magnet]');
      const magnetVal = magnet?.getAttribute('magnet');
      const isMagnet = magnetVal && magnetVal !== 'false';

      // ---- 起手端磁吸：端口圆点只有几像素，要求精准命中很难拉出线 ----
      // 未命中圆点、但落在本器件某个端口 START_SNAP_PX 以内时，同样从该端口起线。
      let startPort: string | null = isMagnet ? (magnet?.closest('.joint-port-body')?.getAttribute('port') ?? null) : null;
      if (!startPort && evt.clientX != null) {
        const own = collectPortDots(paper, String(cellView.model.id));
        const near = nearestPortDot(paper, own, evt.clientX, evt.clientY, 14);
        if (near) startPort = near.portId;
      }

      if (startPort) { startWireDrag(cellView.model, startPort, evt); return; }

      // 放大镜图标（digitaljs 渲染为 a.zoom，事件 click a.zoom -> zoomInCircuit）：
      // 单击就展开内部电路。原先这里统一 preventDefault，把 a.zoom 的 click 也挡掉了，
      // 只能退化成「400ms 内双击」兜底，于是表现为要点两次。
      // 判定是否点在放大镜上。不能用 evt.target / elementFromPoint：
      // 放大镜是 foreignObject 里的 <a class="zoom">🔍</a>，浏览器命中测试常常只给到外层
      // <svg>，两者都拿不到 a.zoom，于是下面的 preventDefault 会把 digitaljs 的
      // `click a.zoom` 一起掐掉（时好时坏）。改用几何判定：看点击坐标是否落在其矩形内。
      let onZoom = false;
      const zoomEl = cellView.el?.querySelector?.('a.zoom');
      if (zoomEl && evt.clientX != null && typeof zoomEl.getBoundingClientRect === 'function') {
        const zr = zoomEl.getBoundingClientRect();
        onZoom = evt.clientX >= zr.left && evt.clientX <= zr.right
              && evt.clientY >= zr.top && evt.clientY <= zr.bottom;
      }
      if (!onZoom) {
        const hit = document.elementFromPoint(evt.clientX, evt.clientY);
        onZoom = !!(hit?.closest?.('a.zoom'));
      }
      if (onZoom && cellView.model.get('type') === 'Subcircuit') {
        evt.stopPropagation();
        evt.preventDefault();
        setInnerCell(cellView.model);
        return;
      }

      evt.stopPropagation();
      evt.preventDefault();

      const id = cellView.model.id;
      const now = Date.now();
      if (lastClickId === id && now - lastClickAt < 400) {
        lastClickId = null;
        if (cellView.model.get('type') === 'Subcircuit') { setInnerCell(cellView.model); return; }
        // 注释：双击进入二次编辑（正向文字，提交后保持原旋转/镜像状态）
        if (isAnnotation(cellView.model)) {
          setSelection([id]);
          startNoteEditRef.current?.(cellView.model, false);
          return;
        }
      }
      lastClickId = id;
      lastClickAt = now;
      const additive = evt.shiftKey || evt.ctrlKey || evt.metaKey;
      let ids: string[];
      if (additive) {
        const cur = new Set(selectionRef.current);
        cur.has(id) ? cur.delete(id) : cur.add(id);
        ids = [...cur];
      } else {
        ids = selectionRef.current.has(id) ? [...selectionRef.current] : [id];
      }
      setSelection(ids);
      if (additive) return;

      const startLocal = paper.clientToLocalPoint(evt.clientX, evt.clientY);
      const orig = new Map<string, any>();
      selectionRef.current.forEach(sid => {
        const c = paper.model.getCell(sid);
        if (c && !c.isLink()) orig.set(sid, c.position());
      });
      let dragged = false;
      const onMove = (e: MouseEvent) => {
        // ⑨：拖器件（含拖正在编辑的那颗注释本体）＝离开编辑态——cell 的 position 变更不走
        // React 渲染，编辑框不同步＝双框。这里第一拍就收（同步闸防重入）。
        closeNoteOnDrag();
        const p = paper.clientToLocalPoint(e.clientX, e.clientY);
        const dx = p.x - startLocal.x, dy = p.y - startLocal.y;
        if (Math.abs(dx) + Math.abs(dy) > 1) dragged = true;
        orig.forEach((pos, sid) => {
          const c = paper.model.getCell(sid);
          if (c) c.set('position', { x: snapVal(pos.x + dx), y: snapVal(pos.y + dy) });
        });
      };
      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        // 单击（未拖动）输入引脚即切换电平。digitaljs 自带的可点区域只是中心 60% 的
        // btnface，在 30×30 的引脚上仅约 18px，极难点中，用户往往据此认为
        // 「逻辑门接了输入却算不出输出」。这里让整个引脚都可点击。
        if (!dragged && cellView.model.get('type') === 'Input') {
          try {
            ensureSimRunning();
            (cellView.model as any).toggleInput?.();
            scheduleDrc();
            commit();
            return;
          } catch { /* ignore */ }
        }
        if (dragged) commit();
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
      activeSessions.push(() => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      });
    });

    const onGraphChange = () => scheduleDrc();
    paper.model.on('add', onGraphChange);
    paper.model.on('remove', onGraphChange);
    paper.model.on('change:source', onGraphChange);
    paper.model.on('change:target', onGraphChange);
    paper.model.on('change:bits', onGraphChange);

    // Keyboard
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      // R667wm：模态/对话框里的按钮焦点也⛔ 吃画布全局键（Ctrl+S/Z/A…）；可编辑区同样让路。
      if (target && target.closest?.('[contenteditable="true"], [role="dialog"], [aria-modal="true"]')) return;
      // UI-33：非活动沙盒格 ⛔ 吃全窗口画布快捷键（Ctrl+S/Z/A、Delete、方向键等）。
      // paneActive 是宿主给的权威活动位（undefined＝独立页/旧宿主，退回 pane 探针）；活动格内还要
      // 区分“最后点的是本格 tab”与“焦点已去 AI/编辑器/全局树”——后者 paneHere=false，不能吃键。
      const paneAllowed = paneActiveRef.current === false
        ? false
        : paneHereRef.current || (paneActiveRef.current === true && paneTabRef.current);
      if (!paneAllowed) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'a') { e.preventDefault(); selectAll(); return; }
      if (mod && k === 'c') { copySelection(); return; }
      if (mod && k === 'x') { copySelection(); deleteSelection(); return; }
      if (mod && k === 'v') { pasteClipboard(); return; }
      if (mod && k === 'd') { e.preventDefault(); duplicateSelection(); return; }
      if (mod && k === 's') { e.preventDefault(); handleSave(); return; }
      // Ctrl+F＝部件搜索（用户裁决：画布聚焦时归部件搜索；套壳里编辑器是原生的，⛔ 抢这条键）。
      // ⑫（R466）：isCanvasFindKey 门控——paneHereRef=false（用户最后落在别格/树/编辑器）时
      // ⛔ 接枪：弹窗是 fixed 盖脸层，「在 .v 里按 Ctrl+F 却弹出沙盒部件搜索」＝这颗监听没有
      // pane 门控（审查① #9 在册正主）。判定件不真吃键就不 preventDefault（Monaco/浏览器照旧）。
      if (mod && k === 'f') {
        if (!isCanvasFindKey({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, targetTag: target?.tagName ?? null }, paneAllowed)) return;
        e.preventDefault(); setPartSearchOpen(true); return;
      }
      // R830：右键菜单写着「适应窗口 Shift+F」，沙盒此前没有这颗键。
      if (e.shiftKey && !mod && !e.altKey && k === 'f') { e.preventDefault(); zoomToFit(); return; }
      if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if (mod && k === 'y') { e.preventDefault(); redo(); return; }
      if (mod && k === 'r') { e.preventDefault(); rotateSelection(e.shiftKey ? -90 : 90); return; }
      if (mod && (k === '0' || e.key === ')')) { e.preventDefault(); resetView(); return; }
      // R667vd：Esc 只归本格——旧形在 AI 面板/设置/其他分栏按 Esc 也会清掉沙盒选中、
      // 关掉沙盒菜单（document 监听无 pane 门控）。探针判定不真吃键就不碰。
      if (e.key === 'Escape') {
        if (!paneAllowed) return;
        // R667wl：对话框/模态开着时 Esc 归它（useEscapeClose 的 window 监听晚于本 document 监听），
        // 旧形会先把画布选中/内层格清掉再让模态关——Esc 只该退最上一层。
        if ((e.target as HTMLElement | null)?.closest?.('[role="dialog"], [aria-modal="true"]')) return;
        e.preventDefault();
        e.stopPropagation();
        if (menuOpenRef.current) { setMenu(null); return; }
        setSelection([]); setInnerCell(null); return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        // R667vs：焦点在工具条/侧栏/文件行的原生控件上时，Delete/Backspace 不是「删画布选中」——
        // 旧形只挡输入域，Tab 到「保存」再按 Delete 会把画布选中的器件一并删掉。
        if (target?.closest?.('button, a[href], [role="button"], [contenteditable="true"]')) return;
        if (!selectionRef.current.size) return;
        e.preventDefault();
        deleteSelection();
        return;
      }
      if (e.key.startsWith('Arrow')) {
        if (!selectionRef.current.size) return;
        e.preventDefault();
        // R541·C6（18 号档）：gridSize 走 ref 现值——大 effect 闭包捕获 effect 帧的
        // gridSize（settings 不在 big-effect deps），改网格后方向键步进仍是旧值直到
        // 切档（r18「settings→闭包」家族第三条）。
        const gs = gridSizeRef.current;
        const step = e.shiftKey ? gs * 4 : gs;
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]!;
        nudgeSelection(d[0], d[1]);
        commit();
      }
    };
    document.addEventListener('keydown', onKey);

    // ⑫（R466）：pane 门控探针——捕获阶段记「最后一次指针/焦点落点在不在这颗沙盒根」。
    //  纯记账：⛔ stopPropagation/preventDefault（不碰任何既有链路）；root 探针读渲染根的
    //  ref（含沙盒侧栏/工具条——点本格任何非画布面也算「在本格」，⛔ 只认 paper 太窄）。
    const onPaneProbe = (e: Event) => {
      const t = e.target as Node | null;
      if (!t || !paneRootRef.current) return;
      paneHereRef.current = paneRootRef.current.contains(t);
      const el = t instanceof Element ? t : (t.parentElement as Element | null);
      paneTabRef.current = !!el?.closest?.('.dv-tab');
    };
    document.addEventListener('pointerdown', onPaneProbe, true);
    document.addEventListener('focusin', onPaneProbe, true);

    // ⑨（R466）：拖动/滚轮一开始就收注释编辑态（提交草稿）。commitNote 的同步 ref 闸保证
    //  连发（每帧 mousemove）与 blur 补发都只提交一次；没有编辑态时这调用是零开销空转。
    const closeNoteOnDrag = () => { commitNoteRef.current(); };

    const onWheel = (e: WheelEvent) => {
      // ⑨：滚轮平移/Ctrl+滚轮缩放都改 paper 的 translate/scale——编辑 overlay 不跟（同双框机理），先收编辑态。
      closeNoteOnDrag();
      if (e.ctrlKey) {
        e.preventDefault();
        // 以光标为锚点（与展开图同一份实现）。原来这里只 paper.scale(k) 不补平移，
        // 放大几倍后整块内容滑出视野 —— 就是用户报的「一缩放画面就没了」。
        zoomPaperAtClient(paper, e.clientX, e.clientY, e.deltaY > 0 ? 1 / 1.1 : 1.1, 0.3, 3);
      } else {
        e.preventDefault();
        const t = paper.translate();
        // 与编译模式同一套交互：滚轮＝上下平移、Shift+滚轮＝左右平移（触控板的 deltaX 天然横移）
        if (e.shiftKey) {
          paper.translate(t.tx - e.deltaY, t.ty);
        } else {
          paper.translate(t.tx - e.deltaX, t.ty - e.deltaY);
        }
      }
    };
    root.addEventListener('wheel', onWheel, { passive: false });

    let panning = false, panStartX = 0, panStartY = 0, origTx = 0, origTy = 0, panMoved = false;
    const onPanDown = (e: MouseEvent) => {
      if (e.button !== 2) return;
      panning = true; panMoved = false;
      panStartX = e.clientX; panStartY = e.clientY;
      const t = paper.translate();
      origTx = t.tx; origTy = t.ty;
      e.preventDefault();
    };
    const onPanMove = (e: MouseEvent) => {
      if (!panning) return;
      if (Math.abs(e.clientX - panStartX) + Math.abs(e.clientY - panStartY) > 4) panMoved = true;
      // ⑨：平移第一拍就收注释编辑——编辑 overlay 是当帧落位的 textarea，paper.translate 不触发
      // React 渲染，便签跟着画布走而编辑框钉在原地＝用户报的「两个文本框」。
      closeNoteOnDrag();
      paper.translate(origTx + (e.clientX - panStartX), origTy + (e.clientY - panStartY));
    };
    const onPanUp = (e: MouseEvent) => {
      // 必须先确认这次右键按下确实发生在画布上（onPanDown 置位 panning）。
      // 监听器挂在 document mouseup 上：若用户在侧边栏右键，panning=false，
      // 但旧的 panMoved=false 残留会让这里继续执行 —— elementFromPoint 落在
      // 侧栏元素上就弹出画布菜单盖在侧栏上（R34 用户报告「侧栏右键弹的是画布菜单」）。
      const startedOnCanvas = panning;
      panning = false;
      if (!startedOnCanvas || e.button !== 2 || panMoved) return;
      panMoved = false;
      const x = e.clientX, y = e.clientY;
      const el = document.elementFromPoint(x, y) as HTMLElement | null;
      const modelEl = el?.closest?.('[model-id]');
      const id = modelEl?.getAttribute('model-id') || null;
      const cell = id ? paper.model.getCell(id) : null;
      if (cell && !selectionRef.current.has(id as string)) setSelection([id as string]);
      if (cell && typeof cell.isLink === 'function' && cell.isLink()) openLinkMenu(x, y, id as string);
      else if (cell) openCellMenu(x, y, id as string);
      else openBlankMenu(x, y);
    };
    root.addEventListener('mousedown', onPanDown, true);
    document.addEventListener('mousemove', onPanMove);
    document.addEventListener('mouseup', onPanUp);

    const onContextMenu = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); };
    root.addEventListener('contextmenu', onContextMenu);

    const resize = () => {
      syncPaperSize();
    };
    resize();
    requestAnimationFrame(resize);
    const ro = new ResizeObserver(resize);
    ro.observe(root.parentElement!);

    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPaneProbe, true);
      document.removeEventListener('focusin', onPaneProbe, true);
      root.removeEventListener('wheel', onWheel);
      root.removeEventListener('mousedown', onPanDown, true);
      root.removeEventListener('contextmenu', onContextMenu);
    document.removeEventListener('mousemove', onPanMove);
    document.removeEventListener('mouseup', onPanUp);
    document.removeEventListener('mousedown', onDocZoomDown, true);
    // T1：兜底摘除全部在途会话（正常会话已由 onUp 自摘，removeEventListener 幂等）
    while (activeSessions.length) {
      try { activeSessions.pop()!(); } catch { /* 逐条尽力 */ }
    }
      ro.disconnect();
      if (drcTimer) clearTimeout(drcTimer);
      // Persist the LIVE topology: switching panels unmounts this component.
      try {
        if (activeFile && paper.model.getCells().length) {
          sandboxStore.save(activeFile.id, JSON.stringify(serializePaper(paper)));
        }
      } catch { /* ignore */ }
      try { circuit.stop(); } catch { /* best-effort：失败不阻断主流程 */ }
      partSourceRef.current = null;   // ⑫：本格自管源同源清空（identity 纪律同 unregister）
      // R541·C10（18 号档）：window 级调试钩随画布卸载置空——旧形卸载后仍指向已
      // remove() 的 paper ＝QC 探针假读数（01 号档 #20 __vvTermProbe 同族，这次补上清理）。
      {
        const w = window as any;
        w.__sandboxPaper = null;
        w.__sandboxCircuit = null;
        w.__sandboxSimObservation = null;
        w.__sandboxSelection = null;
        w.__sandboxExport = null;
        w.__sandboxGates = null;
        w.__sandboxHistory = null;
        w.__sandboxDrc = null;
      }
      paper.remove();
    };
    // 建树 effect 的依赖是“会换一张画布”的离散事件（引擎就绪/换文件/重置/历史栈主人），
    // ⛔ 把 activeFile/settings/theme 这些每次渲染都换身份的读点全塞进来——那会让改网格、
    // 改连线风格、切主题都重建画布，undo/选择/缩放当场清空。生命周期重跑点已由
    // activeFile?.id / resetNonce 显式表达；其余读点走 ref 或本帧快照。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineReady, activeFile?.id, spawnCell, resetNonce, selectAll, copySelection, deleteSelection,
      pasteClipboard, duplicateSelection, rotateSelection, alignSelection, distributeSelection,
      nudgeSelection, undo, redo, resetView, commit, rebuildFromJson, zoomBy, zoomToFit,
      openCellMenu, openLinkMenu, openBlankMenu, showToast, ensureSimRunning, simObservation]);

  /** 新建沙盒文件。给了 name 用它（弹窗流程）；不给则自动编号（右键菜单之外的兜底）。 */
  const handleNew = (name?: string) => {
    let finalName = (name || '').trim();
    if (!finalName) {
      let n = files.length + 1;
      finalName = t('电路_{n}.djs', { n });
      while (files.some(f => f.name === finalName)) { n++; finalName = t('电路_{n}.djs', { n }); }
    }
    const f = sandboxStore.create(finalName);
    sandboxStore.setActiveId(f.id);
    setActiveFile(f);
    refreshList();
  };

  const handleOpen = (f: SandboxFile) => {
    if (activeFile && paperRef.current) {
      sandboxStore.save(activeFile.id, stripBoundInlineJson(JSON.stringify(serializePaper(paperRef.current)), scopeRef.current));
    }
    sandboxStore.setActiveId(f.id);
    // Q1（卷二十八质检）：f 是文件树 state 里的**旧列表快照**——commit 即时落盘只进
    // store 不 refreshList，拿旧 f 重建画布会把「切走后又切回」的编辑显成丢失
    // （数据其实在 store 里，reload 才回来）。重建一律读 store 最新实体
    // （与 handleFileRename 路径「effect 读 activeFile.graphJson 旧快照」同款实测教训）。
    setActiveFile(sandboxStore.get(f.id) ?? f);
  };

  const handleSave = () => {
    if (!activeFile || !paperRef.current) return;
    if (docRef.current) {
      // 文档模式：Ctrl+S = 立即把当前画布全量串交给宿主（与 commit 同一条出口）
      const snap = JSON.stringify(serializePaper(paperRef.current));
      try { docRef.current.onCommit(stripBoundInlineJson(snap, scopeRef.current)); } catch { /* ignore */ }
      forceUpdate((n) => n + 1);
      return;
    }
    const snap = JSON.stringify(serializePaper(paperRef.current));
    if (activeFile.kind === 'gate') {
      // 旧 .gate（迁移前遗留）：保存时同步为同文件夹的可编辑部件，实例随之生效
      try { savePartFile(baseName(activeFile.name).replace(/\.gate$/i, ''), JSON.parse(snap), scopeRef.current); } catch { /* ignore */ }
    } else {
      sandboxStore.save(activeFile.id, stripBoundInlineJson(snap, scopeRef.current));
    }
    refreshList();
    forceUpdate(n => n + 1);
  };
  (window as any).__sandboxSave = handleSave;

  const handleStep = () => {
    const circuit = circuitRef.current;
    if (!circuit) return;
    // R630／#237 副案：旧臂 `circuit.updateGatesNext?.()` 实测**首发即 throw**（引擎
    // 队列未热）被 `catch {}` 全吞＝「单步」按钮与 sim.step 对沙盒是空炮（幕字据
    // .tmpbuild/r630t1.out.log：step 后 nets 原样）。换与编译画布同一颗 stepOnceOn：
    // 无 Clock＝沉降一帧；有 Clock＝拉低→沉降→拉高→沉降（一个上升沿）。
    stepOnceOn(circuit, paperRef.current?.model.getElements() ?? []);
  };

  const handleReset = () => {
    const live = paperRef.current ? serializePaper(paperRef.current) : null;
    pendingResetJsonRef.current = live ? JSON.stringify(live) : (activeFile?.graphJson ?? null);
    try { circuitRef.current?.stop(); } catch { /* best-effort：失败不阻断主流程 */ }
    setResetNonce(n => n + 1);
  };

  const handlePlayPause = () => {
    const c = circuitRef.current;
    if (!c) return;
    const next = !running;
    simManualToggleRef.current = true;      // X25：从这一刻起这张画布的运行态归用户，晚到的配置⛔ 再插手
    runningRef.current = next;
    setRunning(next);
    // UI-64：运行也必须走钳制臂（旧形 c.start() 绕过器件数下限，大图一开跑就饿死渲染）。
    try { if (next) startSimClamped(c); else c.stop(); } catch { /* best-effort：失败不阻断主流程 */ }
  };

  const clearSelectionForExport = useCallback(() => setSelectionRef.current([]), []);

  const handleExportSvg = async (): Promise<boolean> => {
    if (!paperRef.current) return false;
    clearSelectionForExport();
    // 导出保存框只认基名：activeFile.name 可能是 `examples/foo.v` 或 `examples\foo.v` 这样的相对路径，
    // 带分隔符交给原生另存框会被判「文件名无效」。目录只用于画布定位，落点由用户在框里选。
    const base = activeFile ? (activeFile.name.split(/[\\/]/).pop() || activeFile.name) : '';
    const name = activeFile ? base.replace(/\.djs$/i, '') : t('电路');
    // UI-72：命令回执必须等真实落盘结果。取消/失败 ⛔ 回 ok:true——MCP/自动化会把
    // “对话框取消了”当成“文件已生成”继续跑。
    const r = await exportSvg(paperRef.current, `${name}.svg`);
    if ('savedAs' in r) {
      // R213·§4#2 收尾补口：导出成功的 toast 加「打开所在目录」（CanvasApp 告示条同款，§8BK 开放小口收口）。
      // sticky＝用户来得及点；桥上⛔ 传路径（revealLastExport 无实参），落点只在宿主手里；
      // 浏览器档没有系统文件管理器＝不长钮。网表那臂走 <a download>（没有宿主落点）⛔ 挂这颗钮。
      showNotice(
        t('SVG 已导出：{path}', { path: r.savedAs })
          // R299／#192：覆盖掉的那一份被网留下了就说出来（与编译画布那句同一串文案＝同一个 i18n 键，
          // ⛔ 两处各造一句）；`snapshot` 为 null＝这一档没盖过谁（或浏览器下载那一档宿主⛔ 那张网）。
          + (r.snapshot !== null ? t('（覆盖了那份档，旧文留在第 {n} 版）', { n: r.snapshot }) : ''),
        {
          sticky: true,
          // 批次⑤：钮的「点了先关」归渲染层（run 后 dismiss）；退场后回调由服务层守卫成 no-op。
          action: hostId() === 'vscode' ? {
            label: t('打开所在目录'),
            run: () => {
              getHost().then((h) => h.revealLastExport()).catch((e) =>
                showToast(t('打开所在目录失败：{msg}', { msg: errorText(e, 140) })));
            },
          } : undefined,
        },
      );
      return true;
    }
    if (r.notSaved === 'cancelled') showToast(t('导出已取消（没有写文件）。'));
    else if (r.notSaved === 'noCircuit') showToast(t('画布尚未就绪，没有可导出的图形。'));
    // 批次⑩ action 漏斗：失败当场给一颗「重试」（带钮＝sticky，⛔ 2.8s 自退把钮带走）。
    else showToast(t('SVG 导出失败：{msg}', { msg: errorText(r.why, 60) }),
      { sticky: true, action: { label: t('重试'), run: () => { void handleExportSvg(); } } });
    return false;
  };

  // 综合网表（用户裁决：沙盒的 Verilog 导出改名为「综合网表」——它就是网表：
  // 门/触发器/常量转结构化 Verilog；不再单独提供第二个"Verilog"出口）
  const handleExportNetlist = () => {
    if (!paperRef.current || !activeFile) return;
    try {
      const name = activeFile.name.replace(/\.djs$/i, '').replace(/[^\w]/g, '_') || 'sandbox_circuit';
      const v = generateVerilog(paperRef.current, name);
      const blob = new Blob([v], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `${name}.v`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(t('综合网表已导出：') + name + '.v');
    } catch (e: any) {
      // 批次⑩ action 漏斗：网表导出是同步 try/catch，失败同样挂「重试」。
      showToast(t('综合网表导出失败：{msg}', { msg: errorText(e, 60) }),
        { sticky: true, action: { label: t('重试'), run: () => handleExportNetlist() } });
    }
  };

  /**
   * 把一个 Subcircuit 实例**换绑**到另一个部件文件（编译模式「模块绑定」在沙盒侧
   * 的显式入口）。
   *
   * 必须重建而不是就地 set：digitaljs 的 Subcircuit.initialize 只在构造期按内图
   * 的 Input/Output 生成端口表，改 celltype/graph 都不会重算端口 —— 就地改会让
   * 已接的线指到不存在的端口上。这里按端口 id 把原连线接回，接不上的丢弃并计数。
   */
  const rebindSubcircuitCell = useCallback((cellId: string, newName: string): boolean => {
    const paper = paperRef.current;
    const digitaljs = (window as any).digitaljs;
    if (!paper || !digitaljs) { showToast(t('画布尚未就绪')); return false; }
    const old = paper.model.getCell(cellId);
    if (!old || old.get('type') !== 'Subcircuit') {
      // 68-1：对话框开着时实例被宿主/另一窗口删掉——⛔ 静默假成功；原地给失败脸，外层不关窗。
      showToast(t('实例已不存在或已不是子电路，换绑取消'));
      return false;
    }
    const cellsSnap = resolveDefCells(newName, scopeRef.current);
    if (!cellsSnap?.cells?.length) { showToast(t('部件「{name}」没有可用定义，换绑取消', { name: newName })); return false; }
    const linkSpecs: any[] = [];
    for (const link of paper.model.getConnectedLinks(old)) {
      const s = link.get('source'), t = link.get('target');
      const isSrc = s?.id === old.id;
      const other = isSrc ? t : s;
      linkSpecs.push({
        isSrc, otherId: other?.id, otherPort: other?.port,
        port: (isSrc ? s : t)?.port, netname: link.get('netname'), vertices: link.get('vertices'),
      });
    }
    const pos = old.get('position') || { x: 0, y: 0 };
    const oldLabel = old.get('label');
    try { paper.model.getConnectedLinks(old).forEach((l: any) => l.remove()); } catch { /* ignore */ }
    try { old.remove(); } catch { /* ignore */ }
    const Graph = (paper.model as any).constructor;
    const inner = buildInnerGraph(digitaljs, Graph, cellsSnap, paper.model._display3vl);
    const cell = new digitaljs.cells.Subcircuit({
      // R468（r18[8]）：与 placeCustomGateAt 同一口径——存活图序列化形状（⛔ 原始定义形）。
      type: 'Subcircuit', graph: inner, subcircuitGraph: serializeGraphCells(inner), celltype: newName,
      position: { x: pos.x, y: pos.y }, id: cellId,
    });
    paper.model.addCell(cell);
    try { if (oldLabel) cell.set('label', oldLabel); } catch { /* ignore */ }
    let dropped = 0;
    for (const spec of linkSpecs) {
      if (!spec.otherId || !spec.port) { dropped++; continue; }
      try {
        if (!cell.getPort(spec.port)) { dropped++; continue; }   // 新定义没有这个端口
        const other = paper.model.getCell(spec.otherId);
        if (!other) { dropped++; continue; }
        const args: any = { netname: spec.netname, signal: 'x' };
        // 端点必须用 `id`（沙盒全线一致）：joint 原生的 `cell` 写法能画出来，但
        // serializeGraphCells / loadCells 认的是 `id` —— 用错就是「当场看着对，
        // 存盘重载线全丢」。
        if (spec.isSrc) { args.source = { id: cellId, port: spec.port }; args.target = { id: spec.otherId, port: spec.otherPort }; }
        else { args.source = { id: spec.otherId, port: spec.otherPort }; args.target = { id: cellId, port: spec.port }; }
        if (spec.vertices?.length) args.vertices = spec.vertices;
        paper.model.addCell(new digitaljs.cells.Wire(args));
      } catch { dropped++; }
    }
    scheduleDrcRef.current();
    commitRef.current();
    showToast(t('已换绑到「{name}」{extra}', { name: newName, extra: dropped ? t('，{count} 条连线因新定义没有对应端口被断开', { count: dropped }) : '' }));
    return true;
  }, [showToast]);

  /** 在指定屏幕坐标处放置自定义门（右键菜单二级导航用）；placeCustomGate 走视口中心。
   *  R39 绑定放置：部件文件（可编辑 .djs）→ resolveDefCells（自足 cells）→
   *  buildInnerGraph 合成活图 → 实例按 celltype 名绑定。 */
  const placeCustomGateAt = useCallback((gate: CustomGate, pos: { x: number; y: number }) => {
    const paper = paperRef.current;
    const digitaljs = (window as any).digitaljs;
    if (!paper || !digitaljs) { showToast(t('画布尚未就绪，无法放置自定义门')); return; }
    // 环检测（用户报障 2026-10-11）：把 X 放进 X 自己的定义文件、或 X 的依赖闭包
    // 回指当前部件文件 ⇒ 必成循环依赖——展开渲染会靠断环空壳兜底，但那是退化态，
    // 放置当场就该拒绝并说清环路径。
    const cur = activeFileRef.current;
    const curPartName = cur && cur.role === 'part'
      ? baseName(cur.name).replace(/\.(djs|gate|json)$/i, '') : '';
    if (curPartName) {
      if (gate.name === curPartName) {
        showToast(t('不能把部件「{name}」放进它自己的定义里（自嵌套循环）', { name: curPartName }));
        return;
      }
      const cyc = findPartCycle(gate.name, scopeRef.current);
      if (cyc && cyc.includes(curPartName)) {
        showToast(t('循环依赖：放置后将形成 {chain}，已阻止', { chain: [curPartName, ...cyc].join(' → ') }));
        return;
      }
    }
    const cellsSnap = resolveDefCells(gate.name, scopeRef.current);
    if (!cellsSnap?.cells?.length) {
      // 批次⑩ action 漏斗：「请打开编辑」当场给腿——挂「打开部件」切到该部件文件去修
      // （模式同 handleNew :2413；找不到实体＝档外部件，退回纯文案）。
      const pf = sandboxStore.list().find((f) => f.role === 'part' && f.name === `${gate.folder ? gate.folder + '/' : ''}${gate.name}.djs`);
      showToast(t('部件「{name}」内容为空或已损坏，请打开编辑后重新保存', { name: gate.name }),
        pf ? { sticky: true, action: { label: t('打开部件'), run: () => { sandboxStore.setActiveId(pf.id); setActiveFile(pf); } } } : undefined);
      return;
    }
    try {
      const Graph = (paper.model as any).constructor;
      const inner = buildInnerGraph(digitaljs, Graph, cellsSnap, paper.model._display3vl);
      // R40 修复「found id duplicities in ports」：digitaljs 的 Subcircuit.initialize
      // 用 IO cell 的 `net` 属性作为 port id（subcircuit.mjs L50/L53）—— 门定义里两个
      // 引脚同名（默认都未命名）时 ports id 重复，放置直接失败。这里在构建 inner 后
      // 对 IO 引脚做唯一化命名（in1/in2…、out1/out2…）。
      try {
        const ioCells = inner.getCells().filter((c: any) => ['Input', 'Output'].includes(c.get('type')));
        const used = new Set<string>();
        let inN = 0, outN = 0;
        for (const c of ioCells) {
          const isInput = c.get('type') === 'Input';
          let net = String(c.get('net') || '').trim();
          if (!net || used.has(net)) {
            net = (isInput ? `in${++inN}` : `out${++outN}`);
            while (used.has(net)) net += '_';
            c.set('net', net);
            // 同步 ioname（digitaljs IO cell 的显示/端口名来源）
            try { c.attr('ioname/text', net); c.set('ioname', net); } catch { /* older builds */ }
          }
          used.add(net);
        }
      } catch { /* best effort — dedup is defensive */ }
      const sub = new digitaljs.cells.Subcircuit({
        type: 'Subcircuit',
        graph: inner,
        // R468（r18[8] undo 栈断）：存**活图序列化形状**（与 loadCells/pasteClipboard 同一
        // 形状），⛔ 原始定义 cellsSnap——活图经过 IO 去重（in1/out1）与线编号（N1/N2），
        // 两形状差着键集；undo-rebuild 从存档重解后 re-serialize 的形状跟定义形对不上，
        // 快照比对把漂移当变更推新栈 ⇒ redo 丢（r468-undo-repro2 帧 diff 实锤）。
        subcircuitGraph: serializeGraphCells(inner),
        celltype: gate.name,
        position: { x: snapVal(pos.x), y: snapVal(pos.y) },
      });
      paper.model.addCell(sub);
      try {
        const ports = sub.get('ports');
        if (ports) sub.set('ports', { ...ports });
      } catch { /* best-effort：失败不阻断主流程 */ }
      setSelectionRef.current([sub.id]);
      commitRef.current();
      // M4：用部件即自动写绑定配置（本次解析当场显式化）
      recordPartBinding(gate.name, gate.id);
    } catch (e) {
      console.warn('[自定义门] 放置失败:', e);
      showToast(t('自定义门「{name}」放置失败：{err}', { name: gate.name, err: errorText(e, 80) }));
    }
  }, [snapVal, showToast, recordPartBinding]);

  const placeCustomGate = useCallback((gate: CustomGate) => {
    placeCustomGateAt(gate, viewportCenter());
  }, [placeCustomGateAt, viewportCenter]);

  const handleSaveGate = () => {
    const paper = paperRef.current;
    if (!paper || !activeFile) return;
    const cells = paper.model.getCells();
    const hasIn = cells.some((c: any) => c.get('type') === 'Input');
    const hasOut = cells.some((c: any) => c.get('type') === 'Output');
    if (!hasIn || !hasOut) {
      setGateError(t('至少需要 1 个输入引脚和 1 个输出引脚'));
      return;
    }
    const name = gateName.trim();
    if (!name) { setGateError(t('请输入自定义门名称')); return; }
    // R522（22 号档 G7）：部件名与文件名同一把尺（V_SB_NAME——空/`\ / : * ? " < > |`）。
    // 「另存为部件」对话框那口 askFs 已验；这口是行内输入与 saveGate 落地前的最后一道。
    const sverr = V_SB_NAME(name);
    if (sverr) { setGateError(sverr); return; }
    // R39 绑定入库：整图存为**可编辑部件文件**（.djs，同文件夹）；画布上已放置的
    // 绑定式子部件递归入库并按名绑定 —— 与「复制到沙盒」递归迁移同语义。
    const r = saveGateFromCellsToFolder(name, serializePaper(paper), scopeRef.current);
    refreshGates();
    // 存为部件后自检环（保存不拦——数据已在画布，拦了伤用户；如实警告 + 渲染断环兜底）
    try {
      const cyc = findPartCycle(name, scopeRef.current);
      setCycleWarn(cyc);
      if (cyc) showToast(t('部件「{name}」存在循环依赖：{chain}（展开将显示空壳⟲）', { name, chain: cyc.join(' → ') }));
    } catch { /* ignore */ }
    setSavingGate(false);
    setGateName('');
    setGateError(null);
    showToast(t('已保存部件「{name}」为可编辑电路{extra}', { name, extra: r.nested ? t('（{count} 个子部件已递归入库绑定）', { count: r.nested }) : '' }));
    forceUpdate(n => 1 + n);
  };

  const handleDeleteGate = (g: CustomGate) => {
    if (deleteGateId !== g.id) { setDeleteGateId(g.id); return; }
    // 部件真身是沙盒文件（role:'part'），删部件 = 删那个文件；遗留存档顺带清掉。
    try { sandboxStore.remove(g.id); } catch { /* 文件可能已被删 */ }
    try { customGateStore.remove(g.id); } catch { /* 无遗留档 */ }
    setDeleteGateId(null);
    refreshGates();
    refreshList();
    refreshFolders();
    // R750：删完那颗删除键随行一起卸，焦点落回 body——下一颗部件删除键或侧栏第一颗控件接手。
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== document.body && active !== document.documentElement) return;
      const next = document.querySelector<HTMLElement>(
        '[data-sandbox-sidebar] [data-testid="part-delete"], [data-sandbox-sidebar] button',
      );
      next?.focus();
    });
    showToast(t('已删除部件「{name}」；画布上已放置的同名实例将无法展开（内嵌快照可兜底显示）', { name: g.name }));
  };

  // R452／#221（中①）：删除＝先确认后动手（askFsConfirm 一道闸——与 IDE 文件系统的
  // openDeleteConfirm 对齐；旧注释宣称「与 IDE 一致」实则 IDE 有确认而这里点完即删——那道闸本批补上）。
  // 三颗调用点（门定义/多选/单文件）共用；标题复用 ExplorerOps 的删除确认键位。

  // ============ 文件管理：右键菜单 / 重命名 / 新建 / 粘贴 / 导入导出（对齐 IDE 文件系统） ============

  // 文件系统动作后统一同步：文件树、文件夹、**部件清单**（部件真身就是文件，
  // 删文件要立刻从「自定义部件」里消失，新建/改名要立刻出现并可绑定放置）
  const syncAfterFsOp = () => { refreshList(); refreshFolders(); refreshGates(); };

  // R751：删文件/文件夹后，右键开启者所在行随内容一起卸掉——焦点落回 body。
  // 下一颗文件行、下一颗部件删除键或侧栏第一颗控件接手。
  const focusAfterFsDelete = () => {
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== document.body && active !== document.documentElement) return;
      const next = document.querySelector<HTMLElement>(
        '[data-sandbox-sidebar] [data-sbfile] button, [data-sandbox-sidebar] [data-testid="part-delete"], [data-sandbox-sidebar] button',
      );
      next?.focus();
    });
  };

  // R39：部件是可编辑 .djs 画布文件，与普通电路文件一样单击即打开编辑。
  // 旧 kind:'gate'（迁移前的只读定义）仍走内部查看器兜底。
  const handleFileOpen = (f: SandboxFile) => {
    if (f.kind === 'gate') {
      const name = baseName(f.name).replace(/\.gate$/i, '');
      setInnerCell({ get: (k: string) => (k === 'celltype' ? name : undefined) });
      return;
    }
    handleOpen(f);
    setFileSelIds(new Set([f.id]));
  };

  const handleFileSelectToggle = (id: string) => {
    setFileSelIds((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  };

  const handleDeleteFiles = async (ids: string[]) => {
    // R452／#221（中①）：先确认后动手——标题/正文与 ExplorerOps 的删除确认同一套键位
    // （「永久删除 {name}？」／「永久删除选中的 {n} 项？」）；多选 detail＝名单拼接。
    const names = ids.map((id) => sandboxStore.get(id)?.name ?? id);
    const yes = await askFsConfirm({
      title: ids.length > 1 ? t('永久删除选中的 {n} 项？', { n: ids.length }) : t('永久删除 {name}？', { name: baseName(names[0]) }),
      message: t('此操作无法撤销。'),
      detail: ids.length > 1 ? names.slice(0, 3).map(baseName).join('、') + (names.length > 3 ? '…' : '') : names[0],
      confirmLabel: t('删除'), danger: true,
    });
    if (!yes) return;
    for (const id of ids) sandboxStore.remove(id);
    if (activeFile && ids.includes(activeFile.id)) setActiveFile(null);
    setFileSelIds(new Set());
    syncAfterFsOp();
    focusAfterFsDelete();
    showToast(t('已删除 {count} 个文件', { count: ids.length }));
  };

  /** 扫描电路 JSON 里引用的自定义门（Subcircuit.celltype）名称集合（顶层扫描；
   *  嵌套依赖由门定义闭包 walkGateClosure 递归补齐 —— R37 绑定式存档内嵌
   *  快照已被剥离，嵌套引用住在定义文件里）。 */
  const gateNamesInJson = (text: string): Set<string> => {
    const s = new Set<string>();
    const walk = (j: any, depth = 0) => {
      if (!j || depth > 16) return; // 防御性深度上限（自引用坏档）
      for (const c of j?.cells || []) {
        if (c?.type !== 'Subcircuit') continue;
        if (c.celltype) s.add(String(c.celltype));
        if (c.subcircuitGraph) walk(c.subcircuitGraph, depth + 1);
      }
    };
    try { walk(JSON.parse(text)); } catch { /* ignore */ }
    return s;
  };

  /** 部件依赖闭包：从种子名出发，沿部件文件里 Subcircuit.celltype 引用递归
   *  收集（与编译模式 resolveDependencies 同语义），供 .djs 导出随行。
   *  返回每个部件的 {name, cells}（cells = 该部件文件的可编辑画布内容）。 */
  const walkGateClosure = (seeds: Set<string>, scope: string): { name: string; cells: any }[] => {
    const out: { name: string; cells: any }[] = [];
    const seen = new Set<string>();
    const queue = [...seeds];
    while (queue.length) {
      const name = queue.shift()!;
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const cells = resolveDefCells(name, scope);
      if (!cells) continue;
      out.push({ name, cells });
      const collect = (cs: any[], depth = 0) => {
        if (!cs || depth > 16) return;
        for (const c of cs) {
          if (c?.type !== 'Subcircuit' || !c.celltype) continue;
          if (!seen.has(String(c.celltype))) queue.push(String(c.celltype));
        }
      };
      collect(cells.cells);
    }
    return out;
  };

  const handleExportDjs = (f: SandboxFile) => {
    const cur = sandboxStore.get(f.id) ?? f;
    // 部件随文件走（R39）：把电路引用到的部件**依赖闭包**一并发出（cells 画布
    // 格式），外部共享时打开即自动补注册为可编辑部件，不依赖本机定义。
    const dir = dirOf(cur);
    let payload: string;
    let carried = 0;
    if (cur.kind === 'gate' && cur.circuitJson) {
      // 旧 .gate 定义文件本身导出：直接导出定义内容
      payload = cur.circuitJson;
    } else {
      payload = cur.graphJson;
      try {
        const obj = JSON.parse(cur.graphJson);
        const used = gateNamesInJson(cur.graphJson);
        const defs = walkGateClosure(used, dir);
        if (defs.length) {
          obj.customParts = defs;
          payload = JSON.stringify(obj);
          carried = defs.length;
        }
      } catch { /* 解析失败则原样导出 */ }
    }
    const blob = new Blob([payload], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = baseName(cur.name);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    showToast(carried ? t('已导出 {name}（含 {count} 个部件定义）', { name: baseName(cur.name), count: carried }) : t('已导出 {name}', { name: baseName(cur.name) }));
  };

  // ---- 新协议层：宿主 push（带 cmd）→ 沙盒能力（带 id 回执）------------------
  // 这些 handler 每次渲染重建（闭包吃 running / activeFile 等），故用 ref 持有"本次渲染"
  // 的最新闭包；监听只注册一次（cleanup 移除），⛔ 重复注册、⛔ 捕获过期状态。
  // 观察三颗只消费 simObservation（同一颗 paper/circuit/波形桥），⛔ 另存输入或波形状态。
  type CanvasPushResult = boolean | { ok: boolean; payload: Record<string, unknown> };
  const canvasPushRef = useRef<(p: ParsedCanvasPush) => CanvasPushResult | Promise<CanvasPushResult>>(() => false);
  canvasPushRef.current = (p) => {
    switch (p.cmd) {
      case 'simToggle': handlePlayPause(); return true;
      case 'simStep': handleStep(); return true;
      case 'simReset': handleReset(); return true;
      case 'simSpeed': {
        const ms = p.args.ms;
        // R541·C9（18 号档）：过 simClock 同一颗尺（5–200ms、5ms 量化）——直写旧形
        // `{ms:0}`/负数/1e9 照进店，R475「连播饿死渲染」症状在钳制地板之下回潮。
        if (typeof ms === 'number' && Number.isFinite(ms)) {
          settingsStore.setSandboxSettings({ simSpeedMs: quantizeSimSpeedMs(ms) });
        }
        return true;
      }
      case 'simWave': setWaveOpen((v) => !v); return true;
      case 'simInputs': setIoOpen((v) => !v); return true;
      case SIM_SNAPSHOT:
      case SIM_SET_INPUTS:
      case SIM_READ_WAVE: {
        const target = String(p.args.path ?? '').replace(/\\/g, '/');
        const current = (activeFile?.name ?? '').replace(/\\/g, '/');
        if (!activeFile || target !== current) {
          return { ok: false, payload: { reason: 'sandbox-doc-mismatch', message: `sandbox observation targets "${target}" but active document is "${current}"` } };
        }
        try {
          const payload = p.cmd === SIM_SET_INPUTS
            ? simObservation.setInputs(p.args.inputs as Record<string, 0 | 1>)
            : p.cmd === SIM_SNAPSHOT
              ? simObservation.snapshot()
              : simObservation.readWave();
          return { ok: true, payload: payload as unknown as Record<string, unknown> };
        } catch (e) {
          return { ok: false, payload: { reason: 'sandbox-observation-failed', message: e instanceof Error ? e.message : String(e) } };
        }
      }
      case 'exportSvg':
        // UI-72：真正 await 落盘回执（保存成功才 ok；取消/失败带原因回 false）。
        return handleExportSvg().then((ok) => (ok ? true : { ok: false, payload: { reason: 'export-not-saved', message: t('SVG 未写盘（用户取消或宿主写盘失败）') } }));
      case 'exportNetlist': handleExportNetlist(); return true;
      case 'exportJson':
        if (activeFile) { handleExportDjs(activeFile); return true; }
        return false;
      default:
        return false;
    }
  };
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const p = parseCanvasPush(ev.data);
      if (!p) return;   // 旧包 / 无关包：沙盒本就无旧接收臂，忽略
      // R502 A1：canvas 点名了另一类画布（compile）＝这发不归本画布——静默跳过（⛔ 执行也 ⛔ 回执，
      // 等的人只收对家那一发；点名 sandbox 的照常走下面的执行＋回执）。
      if (p.args.canvas === 'compile') return;
      void (async () => {
        let result: CanvasPushResult;
        try {
          result = await canvasPushRef.current(p);
        } catch (e) {
          // 命令臂同步/异步抛错也必须回执，⛔ 让宿主等满超时还分不清“没执行/执行失败”。
          result = { ok: false, payload: { reason: 'command-failed', message: e instanceof Error ? e.message : String(e) } };
        }
        const ok = typeof result === 'boolean' ? result : result.ok;
        const payload = typeof result === 'boolean'
          ? (ok ? {} : { reason: 'unsupported on sandbox canvas' })
          : result.payload;
        if (p.id !== undefined) {
          postCanvasAck(canvasPushReply(p, ok, payload, 'sandbox'));
        }
      })();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const handlePasteInto = (folder: string) => {
    const cb = fileClipboard;
    if (!cb || !cb.ids.length) return;
    if (cb.cut) {
      sandboxStore.moveFilesToFolder(cb.ids, folder);
      const carried = carryPartDefsAfterMove(cb.ids, folder);
      setFileClipboard(null);
      syncAfterFsOp();
      showToast(t('已移动 {count} 个文件{extra}', { count: cb.ids.length, extra: carried ? t('，随行补齐 {count} 个部件定义', { count: carried }) : '' }));
    } else {
      for (const id of cb.ids) sandboxStore.copyFile(id, folder);
      showToast(t('已粘贴 {count} 个文件', { count: cb.ids.length }));
    }
    if (activeFile?.id) setActiveFile(sandboxStore.get(activeFile.id));
    syncAfterFsOp();
  };

  // R101：新建名字去重统一走 store.getUniqueName（` (N)` 后缀、文件＋文件夹一起查重），
  // 替换沙盒旧 `_N` 循环——沙盒内所有命名路径共用编译模式同一套规则
  const uniqueDjsName = (_list: SandboxFile[], name: string) => {
    const n = name.endsWith('.djs') ? name : name + '.djs';
    const slash = n.lastIndexOf('/');
    const folder = slash >= 0 ? n.slice(0, slash) : '';
    const base = slash >= 0 ? n.slice(slash + 1) : n;
    return (folder ? folder + '/' : '') + sandboxStore.getUniqueName(base, folder);
  };

  const handleFileRenameCommit = (tgt: RenameTarget, name: string) => {
    name = name.trim();
    if (!name) return;
    // R522（22 号档 G7）：行内铅笔的名字过 V_SB_NAME——`a:b`/`*?`/`<>|`/内部 `/` 照拒
    // （对话框路径 askFs 同一把尺；R521 G5 的 leaf 剥离保留为纵深防御）。
    const verr = V_SB_NAME(name);
    if (verr) { showToast(verr); return; }
    const f = sandboxStore.get(tgt.key);
    if (!f) return;
    const isPart = f.role === 'part';
    if (isPart || f.kind === 'gate') {
      // 部件改名 = 重绑定：实例按 celltype 名称绑定部件文件（编译模式语义），
      // 改名后全库扫描改写引用，展开/放置继续命中新部件。
      const base = name.replace(/\.(djs|gate|json)$/i, '');
      const oldName = baseName(f.name).replace(/\.(djs|gate|json)$/i, '');
      const n = renamePartDef(tgt.key, base);
      // R541·C11（18 号档）：撞名 -1 sentinel——引用未动、文件未改名，显式报错收脸
      // （旧形 toast 只报重写计数＝成功脸，半做静默）。⛔ 继续走 rebind/refresh。
      if (n < 0) {
        showToast(t('部件「{name}」已存在——改名未执行，引用未动', { name: base }));
        return;
      }
      // 必须在 refreshGates（会触发画布 effect 重建 → cleanup 持久化）之前
      // 同步活画布：否则画布上仍是旧 celltype 的活实例会把存储盖回去。
      let live = 0;
      try { live = rebindLiveGraph(paperRef.current?.model, oldName, base); } catch { /* ignore */ }
      // 活画布引用的文件实体也要刷新：effect 重建时读 activeFile.graphJson，
      // 若是改名前的旧快照，重建会把旧 celltype 带回来（实测踩坑）。
      if (activeFile) {
        const fresh = sandboxStore.get(activeFile.id);
        if (fresh) setActiveFile(fresh);
      }
      refreshGates();
      syncAfterFsOp();
      showToast(t('已重命名为「{name}」{extra}', { name: base, extra: n || live ? t('，{refCount} 处存储引用 + {liveCount} 个画布实例已重绑定', { refCount: n, liveCount: live }) : '' }));
      return;
    }
    const dir = dirOf(f);
    // R521（G5）：行内改名只收**叶子名**——手输带来的路径段一律剥掉（旧形 `sub/叶名` blur
    // ＝ dirOf 再嵌一层 `sub/sub/叶名`，仓库树套娃）；目录归属只由 dirOf 单一主人决定。
    const leaf = name.split('/').pop() || name;
    // R101：同名去重交给 store（照抄编译模式的 ` (1)` 格式），不再用沙盒旧的 `_1` 后缀
    sandboxStore.rename(tgt.key, dir ? dir + '/' + leaf : leaf);
    if (activeFile?.id === tgt.key) setActiveFile(sandboxStore.get(tgt.key));
    syncAfterFsOp();
  };

  const handleFolderRenameCommit = (tgt: RenameTarget, name: string) => {
    name = name.trim();
    if (!name) return;
    // R522（22 号档 G7）：文件夹名同把尺（对话框路径 askFs 已验，行内铅笔这口补上）。
    const verr = V_SB_NAME(name);
    if (verr) { showToast(verr); return; }
    // R522（22 号档 G8）：回值说话——撞名＝false ⇒ toast 点名（旧形 void 静默：用户以为
    // 改了、树上一颗没动的假成功）；no-op＝true 照常走完同步（⛔ 假失败 toast）。
    if (!sandboxStore.renameFolder(tgt.key, name)) {
      showToast(t('重命名文件夹失败：已有同名文件夹'));
      return;
    }
    if (activeFile?.id) setActiveFile(sandboxStore.get(activeFile.id));
    syncAfterFsOp();
  };

  const handleCreateCommit = (tgt: CreateTarget, name: string) => {
    name = name.trim();
    if (!name) return;
    if (tgt.kind === 'folder') {
      const base = tgt.folder ? tgt.folder + '/' + name : name;
      sandboxStore.createFolder(base);
      showToast(t('已创建文件夹 {name}', { name: base }));
    } else {
      const fullName = uniqueDjsName(files, tgt.folder ? tgt.folder + '/' + name : name);
      const f = sandboxStore.create(fullName);
      sandboxStore.setActiveId(f.id);
      setActiveFile(f);
      showToast(t('已创建 {name}', { name: fullName }));
    }
    syncAfterFsOp();
  };

  /**
   * 移动/剪切进了新文件夹，就把**随行的部件定义**补上（用户裁决 R-B：跨文件夹拖入自动 ensure-def）。
   *
   * 为什么单独要这一步：粘贴（`loadCells` 路径）、剪贴板复制、导入 `.djs` 三条路都跑过
   * `ensureDefsFromCells`，唯独"移动文件"只改 folder 再 sync ⇒ 画布里那些**只有内嵌快照、
   * 还没有同名部件文件**的实例（旧存档、部件被删过的存档）进了新文件夹后仍靠「根→全库」
   * 兜底解析：文件夹不自治，且同文件夹里一旦出现同名部件，解析结果会随遮蔽规则翻面。
   * 按**目标文件夹**作用域补一次定义，让搬过去的文件在新位置自足。
   *
   * 返回这次新建了几颗部件文件（给提示条说实话用）。
   */
  const carryPartDefsAfterMove = (ids: string[], folder: string): number => {
    const before = new Set(sandboxStore.list().map((f) => String(f.id)));
    for (const id of ids) {
      const f = sandboxStore.get(id);
      if (!f || f.role === 'part') continue;      // 部件文件自己就是定义，没有"随行"一说
      try {
        const obj = JSON.parse(f.graphJson || '{}');
        if (Array.isArray(obj?.cells)) ensureDefsFromCells(obj.cells, folder);
      } catch { /* 不是画布格式：不替用户编定义，静默跳过这一颗 */ }
    }
    return sandboxStore.list().filter((f) => !before.has(String(f.id))).length;
  };

  const handleMoveFiles = (ids: string[], folder: string) => {
    sandboxStore.moveFilesToFolder(ids, folder);
    const carried = carryPartDefsAfterMove(ids, folder);
    if (activeFile?.id && ids.includes(activeFile.id)) setActiveFile(sandboxStore.get(activeFile.id));
    syncAfterFsOp();
    showToast(t('已移动 {count} 个文件{dest}{extra}', { count: ids.length, dest: folder ? t(' 到 ') + folder : t(' 到根目录'), extra: carried ? t('，随行补齐 {count} 个部件定义', { count: carried }) : '' }));
  };

  const handleImportDjsFiles = async (list: FileList | null) => {
    if (!list || !list.length) return;
    let imported = 0;
    let partsCarried = 0;
    const partConflicts: string[] = [];
    const normalizePartCells = (cells: any): { cells: any[] } =>
      Array.isArray(cells) ? { cells } : (Array.isArray(cells?.cells) ? cells : { cells: [] });
    /** UI-91：同名本地部件默认保留；内嵌快照挂回导入实例，不让导入静默覆盖或改绑。 */
    const saveImportedPart = (name: string, cells: any, scopeDir: string, mainCells: any[]): boolean => {
      const target = (scopeDir ? scopeDir + '/' : '') + name + '.djs';
      if (sandboxStore.list().some((f) => f.name === target)) {
        partConflicts.push(target);
        const graph = normalizePartCells(cells);
        const walk = (j: any, depth: number): void => {
          if (!j || depth > 16) return;
          for (const c of j?.cells || []) {
            if (c?.type === 'Subcircuit' && String(c.celltype || '') === name && !c.subcircuitGraph) {
              c.subcircuitGraph = { cells: graph.cells };
            }
            if (c?.subcircuitGraph) walk(c.subcircuitGraph, depth + 1);
          }
        };
        walk({ cells: mainCells }, 0);
        return false;
      }
      savePartFile(name, normalizePartCells(cells), scopeDir);
      return true;
    };
    for (const file of Array.from(list)) {
      try {
        const text = await file.text();
        const obj = JSON.parse(text);
        // 目标文件：与源文件同名（保留文件夹结构由用户后续移动）
        const name = uniqueDjsName(sandboxStore.list(), file.name.replace(/\.(json|djs)$/i, '') + '.djs');
        const dir = dirOfName(name);
        // R39：.djs 内嵌的 customParts（cells）自动注册为同文件夹的可编辑部件；
        // 兼容旧 customGates（circuitJson / graphJson）。
        if (Array.isArray(obj.customParts)) {
          for (const p of obj.customParts) {
            if (!p?.name) continue;
            const cells = p.cells || (p.graphJson ? tryParse(p.graphJson) : null);
            if (cells) { if (saveImportedPart(String(p.name), cells, dir, obj.cells)) partsCarried++; }
          }
          delete obj.customParts; // 仅作传输载体，落库不重复存储（绑定式存档）
        }
        if (Array.isArray(obj.customGates)) {
          for (const g of obj.customGates) {
            if (!g?.name) continue;
            if (g.circuitJson) {
              try { if (saveImportedPart(String(g.name), circuitJsonToCells(JSON.parse(String(g.circuitJson))), dir, obj.cells)) partsCarried++; } catch { /* ignore */ }
            } else if (g.graphJson) {
              const cj = tryParse(String(g.graphJson));
              if (cj) { if (saveImportedPart(String(g.name), cj, dir, obj.cells)) partsCarried++; }
            }
          }
          delete obj.customGates;
        }
        if (!Array.isArray(obj?.cells)) {
          // 旧 .gate 定义文件（编译格式）也直接导入为可编辑部件
          const gname = file.name.replace(/\.(gate\.json|gate|json)$/i, '');
          if (obj?.devices) {
            savePartFile(gname, circuitJsonToCells(obj), dir);
            partsCarried++;
            continue;
          }
          throw new Error('not a circuit');
        }
        // 内嵌快照里引用的定义先补齐（仅补缺失），再落库（save 走绑定剥离）
        ensureDefsFromCells(obj.cells, dir);
        const f = sandboxStore.create(name);
        sandboxStore.save(f.id, stripBoundInlineJson(JSON.stringify(obj), dir, { preserveDifferentInline: true }));
        imported++;
      } catch {
        showToast(t('导入失败：{name} 不是有效的电路文件', { name: file.name }));
      }
    }
    if (partsCarried) { refreshGates(); showToast(t('已从文件导入 {count} 个部件定义', { count: partsCarried })); }
    if (imported) showToast(t('已导入 {count} 个电路文件', { count: imported }));
    // 冲突提示最后发：showNotice 单条覆盖，放前面会被“已导入”顶掉。
    if (partConflicts.length > 0) {
      showToast(t('{count} 个同名部件已保留本地版本（导入文件的内嵌实现已随电路保留）：', { count: partConflicts.length })
        + partConflicts.slice(0, 3).join(t('、')) + (partConflicts.length > 3 ? '…' : ''),
      { severity: 'warn', timeoutMs: 5000 });
    }
    syncAfterFsOp();
  };

  const tryParse = (s: string): any | null => { try { return JSON.parse(s); } catch { return null; } };

  const handleFileCtx = (e: React.MouseEvent, f: SandboxFile) => {
    e.preventDefault();
    const inSel = fileSelIds.has(f.id);
    if (!inSel) setFileSelIds(new Set([f.id]));
    const multi = inSel && fileSelIds.size > 1;
    const ids = multi ? Array.from(fileSelIds) : [f.id];
    // 门定义文件（R37）：不是画布，菜单收敛为重命名（=重绑定）/导出/删除
    if (f.kind === 'gate' && !multi) {
      // R101：与编译模式一样**点完弹窗再填**（原来是菜单里直接内联输入框）
      openMenuAt(e.clientX, e.clientY, '', [
        { label: t('重命名（引用将重绑定）'), id: 'rename-gate', action: async () => {
          const v = await askFs({ title: t('重命名门定义'), label: t('名称'), defaultValue: baseName(f.name).replace(/\.gate$/i, ''), confirmLabel: t('重命名'), validate: V_SB_NAME });
          if (v) handleFileRenameCommit({ kind: 'file', key: f.id }, v);
        } },
        { label: t('导出 JSON'), id: 'export-json', action: () => handleExportDjs(f) },
        { label: '---' },
        { label: t('删除门定义'), id: 'delete-gate', danger: true, action: () => handleDeleteFiles([f.id]) },
      ]);
      return;
    }
    const items: ContextMenuItem[] = multi ? [
      { label: t('复制'), id: 'copy', action: () => { setFileClipboard({ ids, cut: false }); showToast(t('已复制 {count} 个文件', { count: ids.length })); } },
      { label: t('剪切'), id: 'cut', action: () => { setFileClipboard({ ids, cut: true }); showToast(t('已剪切 {count} 个文件', { count: ids.length })); } },
      { label: t('部件绑定…'), id: 'bind', action: () => setFileBindingId(f.id) },
      { label: t('删除 {count} 个文件', { count: ids.length }), id: 'delete-multi', danger: true, action: () => handleDeleteFiles(ids) },
    ] : [
      { label: t('打开'), id: 'open', action: () => { const cur = sandboxStore.get(f.id); if (cur) handleFileOpen(cur); } },
      // R100：与编译模式一致的文件级「绑定...」（子电路实例按 celltype 名绑定部件文件）
      { label: t('部件绑定…'), id: 'bind', action: () => setFileBindingId(f.id) },
      // R101：编译模式的文案就是「重命名」，点击后弹 PromptDialog
      { label: t('重命名'), id: 'rename', action: async () => {
        const v = await askFs({ title: t('重命名文件'), label: t('名称'), defaultValue: baseName(f.name), confirmLabel: t('重命名'), validate: V_SB_NAME });
        if (v) handleFileRenameCommit({ kind: 'file', key: f.id }, v);
      } },
      { label: t('创建副本'), id: 'duplicate', action: () => { const c = sandboxStore.duplicate(f.id); syncAfterFsOp(); if (c) showToast(t('已创建副本 {name}', { name: baseName(c.name) })); } },
      { label: t('复制'), id: 'copy', action: () => { setFileClipboard({ ids, cut: false }); showToast(t('已复制到剪贴板')); } },
      { label: t('剪切'), id: 'cut', action: () => { setFileClipboard({ ids, cut: true }); showToast(t('已剪切到剪贴板')); } },
      { label: '---' },
      { label: t('导出 JSON'), id: 'export-json', action: () => handleExportDjs(f) },
      { label: '删除', id: 'delete-file', danger: true, action: () => handleDeleteFiles(ids) },
    ];
    openMenuAt(e.clientX, e.clientY, '', items);
  };

  const handleFolderCtx = (e: React.MouseEvent, path: string) => {
    e.preventDefault();
    const items: ContextMenuItem[] = [
      // R452／#221（低①）：省略号对齐编译模式口径（编译模式无省略号——「新建文件 in {path}」标题键无孪生不动）。
      { label: t('新建文件'), id: 'new-file', action: async () => {
        const v = await askFs({ title: t('新建文件 in {path}', { path }), label: t('文件名'), defaultValue: 'new_circuit.djs', confirmLabel: t('创建'), validate: V_SB_NAME });
        if (v) handleCreateCommit({ kind: 'file', folder: path }, v);
      } },
      { label: t('新建文件夹'), id: 'new-folder', action: async () => {
        const v = await askFs({ title: t('新建子文件夹 in {path}', { path }), label: t('文件夹名称'), defaultValue: 'child', confirmLabel: t('创建'), validate: V_SB_NAME });
        if (v) handleCreateCommit({ kind: 'folder', folder: path }, v);
      } },
      { label: t('粘贴'), id: 'paste', disabled: !fileClipboard, action: () => handlePasteInto(path) },
      { label: '---' },
      { label: t('重命名文件夹'), id: 'rename-folder', action: async () => {
        const v = await askFs({ title: t('重命名文件夹'), label: t('重命名'), defaultValue: baseName(path), confirmLabel: t('重命名'), validate: V_SB_NAME });
        if (v) handleFolderRenameCommit({ kind: 'folder', key: path }, v);
      } },
      // R101：照抄编译模式——**连同内部文件一起删除**，且删除前弹确认把话说清楚
      // （旧实现是"文件移回根目录"，与编译模式的 deleteFolder 语义不一致）
      { label: t('删除文件夹'), id: 'delete-folder', danger: true, action: async () => {
        const n = sandboxStore.countFilesUnder(path);
        const yes = await askFsConfirm({
          title: t('删除文件夹'), danger: true, confirmLabel: t('删除'),
          message: t('确定删除文件夹「{path}」吗？', { path }),
          detail: n ? t('文件夹内的 {count} 个文件（含子文件夹）会一并删除，此操作无法撤销。', { count: n }) : t('文件夹内的文件会一并删除，此操作无法撤销。'),
        });
        if (!yes) return;
        sandboxStore.removeFolder(path);
        if (activeFile?.id) setActiveFile(sandboxStore.get(activeFile.id));
        syncAfterFsOp();
        focusAfterFsDelete();
        showToast(t('已删除文件夹 {path}{extra}', { path, extra: n ? t('，同时删除其中 {count} 个文件', { count: n }) : '' }));
      } },
      { label: '---' },
      { label: t('刷新'), id: 'refresh', action: () => { refreshFolders(); syncAfterFsOp(); showToast(t('已刷新文件列表')); } },
    ];
    openMenuAt(e.clientX, e.clientY, '', items);
  };

  const handleRootCtx = (e: React.MouseEvent) => {
    e.preventDefault();
    // 面板容器也挂了 root 菜单（R34）：树容器冒泡上来的事件在此拦住，避免双重打开
    e.stopPropagation();
    // 顺序与编译模式空白区菜单一致：新建文件 / 新建文件夹 / 导入文件… / — / 粘贴 / 刷新
    const items: ContextMenuItem[] = [
      { label: t('新建文件'), id: 'new-file', action: async () => {
        const v = await askFs({ title: t('新建文件'), label: t('新建文件'), defaultValue: 'new_circuit.djs', confirmLabel: t('创建'), validate: V_SB_NAME });
        if (v) handleCreateCommit({ kind: 'file', folder: '' }, v);
      } },
      { label: t('新建文件夹'), id: 'new-folder', action: async () => {
        const v = await askFs({ title: t('新建文件夹'), label: t('新建文件夹'), defaultValue: 'my_folder', confirmLabel: t('创建'), validate: V_SB_NAME });
        if (v) handleCreateCommit({ kind: 'folder', folder: '' }, v);
      } },
      { label: t('导入文件...'), id: 'import-file', action: () => importInputRef.current?.click() },
      { label: '---' },
      { label: t('粘贴'), id: 'paste', disabled: !fileClipboard, action: () => handlePasteInto('') },
      { label: t('刷新'), id: 'refresh', action: () => { refreshFolders(); syncAfterFsOp(); showToast(t('已刷新文件列表')); } },
    ];
    openMenuAt(e.clientX, e.clientY, '', items, 'files');
  };

  // —— R35：部件 / 层次结构面板右键菜单（此前只有文件面板有，其余面板右键
  //    被 App 的全局 contextmenu preventDefault 吞掉，什么也不弹）——
  const handleModulesCtx = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    openMenuAt(e.clientX, e.clientY, t('部件'), [
      { label: t('展开全部分组'), id: 'expand-all', action: () => setOpenGroups(new Set(PALETTE.map(g => g.group))) },
      { label: t('折叠全部分组'), id: 'collapse-all', action: () => setOpenGroups(new Set()) },
      { label: '---' },
      { label: t('新建部件（保存当前电路）'), id: 'save-gate', action: () => setSavingGate(true) },
      { label: t('放置部件'), id: 'place-part', hint: '▶', action: () => {
        setTimeout(() => openMenuAt(e.clientX, e.clientY, t('放置部件'), gates.length
          ? gates.map(g => ({ label: g.name, hint: t('部件'), action: () => placeCustomGate(g) }))
          : [{ label: t('（暂无自定义门）'), disabled: true }]), 0);
      } },
    ], 'modules');
  };

  const handleHierarchyCtx = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const subIds = (() => {
      const paper = paperRef.current;
      if (!paper) return [] as string[];
      return paper.model.getCells()
        .filter((c: any) => !c.isLink() && c.get('type') === 'Subcircuit')
        .map((c: any) => String(c.id));
    })();
    openMenuAt(e.clientX, e.clientY, t('层次结构'), [
      { label: t('展开全部子电路'), disabled: !subIds.length, action: () => setExpandedSubs(new Set(subIds)) },
      { label: t('收起全部子电路'), disabled: !subIds.length, action: () => setExpandedSubs(new Set()) },
      { label: '---' },
      { label: t('刷新'), id: 'refresh', action: () => forceUpdate(n => n + 1) },
    ], 'hierarchy');
  };

  /** 侧栏容器右键分发：按当前面板弹各自的菜单（行级菜单会 stopPropagation 优先） */
  const handlePanelCtx = (e: React.MouseEvent) => {
    if (panel === 'files') handleRootCtx(e);
    else if (panel === 'modules') handleModulesCtx(e);
    else if (panel === 'hierarchy') handleHierarchyCtx(e);
  };

  const canUndo = historyRef.current.idx > 0;
  const canRedo = historyRef.current.idx < historyRef.current.stack.length - 1;
  const selCount = selectionRef.current.size;

  // ---- 层次结构面板：选中并居中到指定器件（点击层级节点 / DRC 定位都用它） ----
  const focusCell = useCallback((cellId: string) => {
    const paper = paperRef.current;
    if (!paper) return;
    setSelectionRef.current([cellId]);
    try {
      const cell = paper.model.getCell(cellId);
      if (!cell) return;
      const pos = cell.get('position') || { x: 0, y: 0 };
      const sz = cell.size ? cell.size() : { width: 60, height: 32 };
      const sc = paper.scale().sx || 1;
      const r = paper.el.getBoundingClientRect();
      paper.translate(
        r.width / 2 - (pos.x + sz.width / 2) * sc,
        r.height / 2 - (pos.y + sz.height / 2) * sc,
      );
    } catch { /* ignore */ }
  }, []);

  /** 层次结构数据：画布器件按类型分组；自定义门（Subcircuit）可展开其内部电路 */
  const hierarchyTree = (() => {
    const paper = paperRef.current;
    const byType = new Map<string, any[]>();
    let links = 0;
    if (paper) {
      for (const c of paper.model.getCells()) {
        if (typeof c.isLink === 'function' && c.isLink()) { links++; continue; }
        const t = String(c.get('type') || '?');
        if (!byType.has(t)) byType.set(t, []);
        byType.get(t)!.push(c);
      }
    }
    return {
      links,
      groups: Array.from(byType.entries())
        .map(([type, list]) => ({ type, label: CN_NAME[type] ? t(CN_NAME[type]) : type, list }))
        .sort((a, b) => b.list.length - a.list.length),
    };
  })();

  return (
    <div ref={paneRootRef} data-sandbox-pane-root role="region" tabIndex={-1} aria-label={canvasRegionLabel()} style={{ display: 'flex', height: '100%', width: '100%' }}>
      {/* R667wn：选中数变化给读屏一条播报——画布是 canvas，`sm-selected` 只在视觉层。 */}
      <span className="vv-sr-only" role="status" aria-live="polite" data-sandbox-selection-status="">
        {selCount > 0 ? t('已选中 {count} 个对象', { count: selCount }) : ''}
      </span>
      <style>{`
        /* 聚焦/选中高亮＝主题紫。⚠ 特异度必须压过 index.css 的主题规则
           [data-theme=…] .joint-paper .cell .body（0,4,0, !important）——否则
           stroke-width 生效而颜色被灰盖掉（深色主题下看不清，R99 他报的那格）。
           这里用 (0,6,0) 的 [data-theme] .joint-paper .sm-selected 前缀＋!important。 */
        [data-theme] .joint-paper .sm-selected .body, [data-theme] .joint-paper .sm-selected .gate,
        [data-theme] .joint-paper .sm-selected .btnface, [data-theme] .joint-paper .sm-selected .led,
        [data-theme] .joint-paper .sm-selected path.decor,
        [data-theme] .joint-paper .sm-selected .joint-port-body {
          stroke: var(--accent-hover) !important;
          stroke-width: 2.5 !important;
        }
        [data-theme] .joint-paper .sm-selected .connection {
          stroke: var(--accent-hover) !important;
          stroke-width: 3 !important;
        }
        /* 端口圆点与位宽/引脚小字也跟随主题紫，整颗器件一眼可辨 */
        [data-theme] .joint-paper .sm-selected circle.port {
          fill: var(--accent-hover) !important;
        }
        .sm-illegal .connection {
          stroke: #ef4444 !important;
          stroke-width: 3 !important;
          stroke-dasharray: 7 4 !important;
        }
        /* 连线磁吸：吸附中的目标端口高亮，让用户看清会连到哪 */
        .sm-port-snap circle.port {
          stroke: var(--accent) !important;
          stroke-width: 3 !important;
          fill: var(--accent) !important;
        }
        .sm-port-snap text.iolabel, .sm-port-snap text.bits {
          fill: var(--accent) !important;
          font-weight: 600;
        }
      `}</style>
      <SandboxSidebar
        // R591／#26：这两颗吃**落位算式**（`sandboxSidebarFit`）交回的值——⛔ 再把用户拖出来的
        // `sidebarW` 原样递给盒子（宿主窄于「侧栏＋画布最小」时那正是画布被挤没＋凭空可滚的成因）。
        sidebarCollapsed={sidebarFit.collapsed}
        onToggleSidebar={() => {
          if (sidebarFit.autoCollapsed) { setSidebarForcedOpen(true); return; }   // 窄格里那颗＝展开（⛔ 假钮）
          if (onToggleSidebar) onToggleSidebar(); else setSidebarCollapsedLocal((v) => !v);
        }}
        panel={panel}
        sidebarW={sidebarFit.width}
        onSidebarWDragStart={onSidebarWDragStart}
        docMode={docMode}
        onExitSandbox={onExitSandbox}
        importInputRef={importInputRef}
        askFs={askFs}
        handleNew={handleNew}
        handleCreateCommit={handleCreateCommit}
        refreshFolders={refreshFolders}
        syncAfterFsOp={syncAfterFsOp}
        showToast={showToast}
        handlePanelCtx={handlePanelCtx}
        files={files}
        folders={folders}
        activeFile={activeFile}
        fileSelIds={fileSelIds}
        handleFileOpen={handleFileOpen}
        handleFileSelectToggle={handleFileSelectToggle}
        handleFileCtx={handleFileCtx}
        handleFolderCtx={handleFolderCtx}
        handleRootCtx={handleRootCtx}
        handleMoveFiles={handleMoveFiles}
        setActiveFile={setActiveFile}
        handleFileRenameCommit={handleFileRenameCommit}
        handleFolderRenameCommit={handleFolderRenameCommit}
        handleImportDjsFiles={handleImportDjsFiles}
        hierarchyTree={hierarchyTree}
        forceUpdate={forceUpdate}
        expandedSubs={expandedSubs}
        setExpandedSubs={setExpandedSubs}
        focusCell={focusCell}
        setInnerCell={setInnerCell}
        openGroups={openGroups}
        toggleGroup={toggleGroup}
        doAddCell={doAddCell}
        gates={gates}
        placeCustomGate={placeCustomGate}
        handleDeleteGate={handleDeleteGate}
        deleteGateId={deleteGateId}
        drc={drc}
        setSelectionRef={setSelectionRef}
      />

      {/* R101：画布区＝『上方一排按钮栏』+『画布』两行。按钮栏**独占一行**而不是浮在
          画布上——浮层会挡住画布左上角的框选起点（r17 实测：框选只选中 1 颗，期望 ≥6；
          pointer-events 穿透也不够，按钮本体仍压住起点）。样式与右侧调试条同一套令牌；
          title 与 data-* 锚点全部保留（gate 靠它们定位）。 */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {activeFile && (
          <SandboxToolbar
            active={paneActive !== false}
            activeFile={activeFile}
            running={running}
            handlePlayPause={handlePlayPause}
            handleStep={handleStep}
            handleReset={handleReset}
            settings={settings}
            waveOpen={waveOpen}
            setWaveOpen={setWaveOpen}
            undo={undo}
            canUndo={canUndo}
            redo={redo}
            canRedo={canRedo}
            selCount={selCount}
            rotateSelection={rotateSelection}
            handleSave={handleSave}
            savingGate={savingGate}
            gateName={gateName}
            setGateName={setGateName}
            handleSaveGate={handleSaveGate}
            setSavingGate={setSavingGate}
            setGateError={setGateError}
            setExprGenOpen={setExprGenOpen}
            handleExportSvg={handleExportSvg}
            handleExportNetlist={handleExportNetlist}
            handleExportDjs={handleExportDjs}
            setFileBindingId={setFileBindingId}
            setIoOpen={setIoOpen}
            ioOpen={ioOpen}
            onRunDrc={handleRunDrc}
          />
        )}
        <div style={{ flex: 1, overflow: 'hidden', position: 'relative' }}>
          <div ref={wrapperRef} data-sandbox-wrapper style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }} />
          {engineError && !engineReady && (
            <div data-sb-engine-error role="alert" style={{
              position: 'absolute', top: 10, left: 0, right: 0, width: 'fit-content', margin: '0 auto', zIndex: 30,
              maxHeight: 'calc(100% - 16px)', overflowY: 'auto',
              display: 'flex', alignItems: 'center', gap: 8, maxWidth: 'calc(100% - 24px)', boxSizing: 'border-box',
              padding: '8px 10px', borderRadius: 6, background: 'var(--bg-elevated, var(--surface))',
              border: '1px solid var(--ide-error, var(--vscode-errorForeground, #f44))', color: 'var(--text)', fontSize: 'var(--fs-sm)',
              boxShadow: '0 6px 18px var(--vscode-widget-shadow, rgba(0,0,0,.28))',
            }}>
              <span className="codicon codicon-error" aria-hidden="true" style={{ flexShrink: 0, color: 'var(--ide-error, var(--vscode-errorForeground, #f44))' }} />
              <span style={{ minWidth: 0 }}>{t('渲染引擎没能加载：{msg}', { msg: engineError })}</span>
              <button type="button" className="plain" data-sb-engine-retry style={{ flexShrink: 0, minHeight: 24, padding: '1px 8px', boxSizing: 'border-box' }}
                onClick={retryEngine}>{t('重试')}</button>
            </div>
          )}
          {/* ：这颗胶囊原来写 `left:'50%'`＋`transform:translateX(-50%)`——**居中靠移、宽度却按
              「从 50% 起算到父盒右缘」 shrink-to-fit**（真窗实测：480 档父 203 ⇒ 盒只有 102、文字列 35px
              一字一行、连「知道了」钮自己竖成 12×50；1920 档父 1012 ⇒ 半宽 506 > 内容 468 才看不出来）。
              改成 `left:0/right:0` ＋ `width:'fit-content'` ＋ `margin:'0 auto'`＝可用宽交回整条父宽，
              `maxWidth` 那颗帽才真吃得到；图标与「知道了」钮再钉 `flexShrink:0`（⛔ 被挤成一列）。
              宽窗逐颗不变（max-content 468 仍小于可用宽＝盒 468、文字 377、钮 36，真窗已核）。 */}
          {/* （真窗 r601-guide 案）：这颗在册独立颗⛔ 进 R600 那条堆，矮窗自有账——
              480×300 胶囊 [289,213,179,98] 底越宿主 [277,203,203,75] 下缘 33px・⛔ maxH＝「知道了」
              切在盒外；补 maxHeight＋overflowY:auto（同款家法），高宿主⛔ 干预（1440×300 单行
              31 与 480×1152 均帽外）。宽账＝老账 fit-content 居中修不变。 */}
          {docMode && activeFileRef.current?.name === doc?.name && docEmptyGuideHiddenFor !== doc?.name
            && paperRef.current && paperRef.current.model.getCells().length === 0 && (
            <div data-sb-doc-empty-guide style={{
              position: 'absolute', top: 10, left: 0, right: 0, width: 'fit-content', margin: '0 auto', zIndex: 25,
              maxHeight: 'calc(100% - 16px)', overflowY: 'auto',
              display: 'flex', alignItems: 'center', gap: 8, maxWidth: 'calc(100% - 24px)', boxSizing: 'border-box',
              padding: '6px 10px', borderRadius: 6, background: 'var(--bg-elevated, var(--surface))',
              border: '1px solid var(--border)', color: 'var(--text-secondary)', fontSize: 'var(--fs-sm)',
              boxShadow: '0 6px 18px var(--vscode-widget-shadow, rgba(0,0,0,.28))',
            }}>
              <span className="codicon codicon-info" aria-hidden="true" style={{ flexShrink: 0 }} />
              <span role="status">{t('建议先放输入、输出，再从左侧选择逻辑门；点击部件即可放到画布。')}</span>
              <button type="button" className="plain" data-sb-doc-empty-guide-dismiss style={{ flexShrink: 0, minHeight: 24, padding: '1px 8px', boxSizing: 'border-box' }}
                onClick={() => setDocEmptyGuideHiddenFor(doc?.name ?? null)}>{t('知道了')}</button>
            </div>
          )}
          {/* 注释手柄只在选中态显示（annotationCell 的 View 画了 8 个 .ann-h） */}
          <style>{ANNOTATION_CSS}</style>
          {/* 注释编辑 overlay：正向文字（cell 的旋转/镜像保持不动，提交后原样呈现） */}
          {noteEdit && (() => {
            const paper = paperRef.current;
            const cell = paper ? (paper.model.getCell(noteEdit.id) as any) : null;
            const wrap = wrapperRef.current;
            if (!paper || !cell || !wrap) return null;
            const v = cell.findView(paper);
            // ⛔ 视图 el 的 bbox（选中时含 8 颗手柄，文字长高时还含溢出部分）——
            //   编辑框要贴的是**盒子**，取 noteBg 的矩形（90°/180° 旋转下它就是盒子本身）
            const bgEl = v?.el?.querySelector?.('[joint-selector="noteBg"]') as SVGElement | null;
            const r = (bgEl || v?.el)?.getBoundingClientRect?.();
            const wr = wrap.getBoundingClientRect();
            if (!r || !r.width) return null;
            // 编辑框的字号/行距/内边距走**同一份** noteMetrics（⛔ 别在这重算一遍）
            const nm = noteMetrics(cell);
            return (
              <textarea
                data-note-edit=""
                aria-label={t('编辑便签')}
                autoFocus
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                onKeyDown={(e) => {
                  // R667mt：便签是中文高发面；组合态 Esc 只该取消候选，不能把半截便签提交。
                  if (imeComposing(e.nativeEvent)) { e.stopPropagation(); return; }
                  e.stopPropagation();
                  if (e.key === 'Escape') { e.preventDefault(); commitNoteAndStay(); }
                  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); commitNoteAndStay(); }
                }}
                onBlur={commitNote}
                style={{
                  position: 'absolute',
                  left: r.left - wr.left + 2, top: r.top - wr.top + 2,
                  width: Math.max(90, r.width - 4), height: Math.max(44, r.height - 4),
                  zIndex: 26, resize: 'none', boxSizing: 'border-box',
                  background: 'color-mix(in srgb, var(--vscode-editor-background) 94%, transparent)',
                  color: 'var(--vscode-editor-foreground, var(--text))',
                  border: '1.5px solid var(--accent)', borderRadius: 6, outline: 'none',
                  padding: `${Math.max(2, nm.pad - 2)}px ${nm.pad}px`,
                  fontFamily: "'Consolas', 'JetBrains Mono', monospace",
                  fontSize: nm.font, lineHeight: `${nm.lineH}px`,
                }}
              />
            );
          })()}
        {gateError && (
          <div role="alert" style={{ position: 'absolute', top: 52, left: 10, zIndex: 24, fontSize: 'var(--fs-xs)',
            color: 'var(--danger)', background: 'var(--surface)', padding: '2px 6px',
            border: '1px solid var(--border)', borderRadius: 3 }}>{gateError}</div>
        )}
        {/* R100 调试工具条：与编译模式 TabBar rightSlot 的仿真控制**同款样式**
            （surface 胶囊容器 + lucide 图标钮 + 速度滑条 + 波形钮）。title 锚点
            （运行 / 暂停仿真、单步执行、复位仿真、波形）与 SPEED 滑条量纲（5–200）
            全部保留 —— r11/r44/r53/r62/r76 等 gate 靠它们定位。 */}
        {!activeFile && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'var(--text-muted)', fontSize: 'var(--fs-sm)' }}>
            {t('点击 + 新建沙盒文件')}
          </div>
        )}
        {/*  同族（正本见本档 `data-sb-doc-empty-guide`）。 换代（真窗 480 档量得）：
            三颗堆叠条原来各带**固定 top 错位**（`top:8`／`cycleWarn?44:8`／`+(hardHits?34:0)`），
            那是按「每条一行高」写的常量——窄格里上一条换行到 58／89px，下一条的起点没跟涨，
            蓝条首行整段压进红条盒子底下（z30 盖 z29＝字被吞）。修法＝老账·G14 那张错误脸栈同款：
            `data-sb-banner-stack` 一张纵排流容器（fit-content＋margin auto＋gap），条在流里各占
            自己的高度，⛔ 再对位。颗数、锚名、配色、84% 帽、z 段（30＝三颗原值最高）一字未动。
            ：1440×300 矮窗真窗量得——宿主被压矮时横幅总高越过宿主下缘，而宿主
            `overflow:hidden` 把「写全配置」那颗条底切掉。补 maxHeight＋overflowY:auto 帽：
            装得下时帽⛔ 干预（480／1920 读数与加帽前逐字相同），装不下时条栈内自滚＝全条可达。 */}
        {(() => {
          const hits = getBindingAudit((paperRef.current?.model.getCells() ?? []).map((c: any) => ({ type: c.get('type'), celltype: c.get('celltype') })), doc?.initialBindings ?? undefined).map((h) => ({ ctx: h.ctx, name: h.name, file: h.file }));
          const autoHits = hits.filter((h) => h.file !== '');
          const hardHits = hits.filter((h) => h.file === '');
          // R146/R150 绑定完整性提示条（doc 模式）：⛔ 未录入绑定配置的子部件实例（不管解析过没解析过，
          // 实时按当前电路+绑定表审计）——「写全配置」交真相给宿主落 .verilogviz.json，写全后条自动消失。
          // U2/F11 两桶分条：auto＝同名兜底未录（蓝条＋写全钮）／hard＝连部件都没找到（红条・⛔ 写全钮——
          // 没部件可写，指路＝造部件或改实例类型；w11 截图实锤旧形对 hard 全沉默）。
          if (!cycleWarn && !hardHits.length && !(doc?.onFixBindings && autoHits.length > 0)) return null;
          return (
            <div data-sb-banner-stack style={{ position: 'absolute', top: 8, left: 0, right: 0, width: 'fit-content', margin: '0 auto',
              zIndex: 30, maxWidth: '84%', maxHeight: 'calc(100% - 12px)', overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
              {cycleWarn && (
                <div data-sb-cycle-warn role="alert" style={{
                  background: 'var(--vscode-editorWarning-background, rgba(217,119,6,0.95))',
                  /* R497 I-1（wb41）：横幅字色改吃成对令牌——旧 editorWarning-foreground 配横幅底
                   * light 同色 1.00:1 字不可见。 */
                  color: 'var(--vv-fg-on-warning-banner, #1f1f1f)', padding: '6px 12px', borderRadius: 6,
                  fontSize: 'var(--fs-xs)', boxShadow: '0 6px 18px var(--vscode-widget-shadow, rgba(0,0,0,.28))' }}>
                  {t('部件循环依赖：{chain} —— 回边层已按空壳⟲渲染，请进部件定义删除嵌套实例', { chain: cycleWarn.join(' → ') })}
                </div>
              )}
              {hardHits.length > 0 && (
                <div data-sb-bind-hard role="alert" style={{
                  background: 'var(--vscode-inputValidation-errorBackground, rgba(140,30,45,0.94))',
                  color: 'var(--vscode-editorError-foreground, #f1f1f1)', padding: '6px 12px', borderRadius: 6,
                  fontSize: 'var(--fs-xs)', display: 'flex', gap: 10, alignItems: 'center',
                  boxShadow: '0 6px 18px var(--vscode-widget-shadow, rgba(0,0,0,.28))' }}>
                  <span>⛔ {t('{count} 个子部件实例找不到对应部件：', { count: hardHits.length })}{hardHits.slice(0, 4).map((h) => h.name).join(t('、'))}{hardHits.length > 4 ? t(' …（共 {count}）', { count: hardHits.length }) : ''}——{t('请先造部件档或改正实例类型。')}</span>
                </div>
              )}
              {doc?.onFixBindings && autoHits.length > 0 && (
                <div data-sb-bind-audit style={{
                  background: 'var(--vscode-editorInfo-background, rgba(14,99,156,0.92))',
                  color: 'var(--vscode-editorInfo-foreground, #fff)', padding: '6px 12px', borderRadius: 6,
                  fontSize: 'var(--fs-xs)', display: 'flex', gap: 10, alignItems: 'center',
                  boxShadow: '0 6px 18px var(--vscode-widget-shadow, rgba(0,0,0,.28))' }}>
                  <span role="status">⚠ {t('{count} 个子部件实例靠', { count: autoHits.length })}<b>{t('同名兜底')}</b>{t('解析、未录入绑定配置：')}{autoHits.slice(0, 4).map((h) => h.name).join(t('、'))}{autoHits.length > 4 ? t(' …（共 {count}）', { count: autoHits.length }) : ''}</span>
                  <button type="button" data-doc-fix-all onClick={() => doc.onFixBindings!(autoHits)} style={{ cursor: 'pointer', border: '1px solid currentColor', borderRadius: 4, background: 'transparent', color: 'inherit', minHeight: 24, padding: '0 8px', fontSize: 'inherit', flexShrink: 0 }}>{t('写全配置')}</button>
                </div>
              )}
            </div>
          );
        })()}
        {innerCell && (
          <SandboxExpandModal
            cell={innerCell}
            theme={theme}
            scope={scope}
            onClose={() => setInnerCell(null)}
          />
        )}
        {waveOpen && (
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 40 }}>
            <WaveformPanel
              getChannels={waveGetChannels}
              getSample={waveGetSample}
              resetKey={activeFile?.id ?? ''}
              running={runningRef.current}
              onClose={() => setWaveOpen(false)}
            />
          </div>
        )}
        {memViewCell && (
          <MemoryViewModal
            cell={memViewCell}
            circuitRef={circuitRef}
            onClose={() => { setMemViewCell(null); commit(); }}
          />
        )}
        {partSearchOpen && (
          <PartSearchDialog
            open
            onClose={() => setPartSearchOpen(false)}
            getSource={() => partSourceRef.current}
          />
        )}
        {memPortsDlg && paperRef.current?.model.getCell(memPortsDlg) && (
          <MemPortsModal
            cell={paperRef.current.model.getCell(memPortsDlg)}
            onClose={() => { setMemPortsDlg(null); commit(); }}
            onApply={(patch) => {
              const rebuilt = reconfigureCell(memPortsDlg, patch);
              setMemPortsDlg(null);
              showToast(rebuilt
                ? t('存储器已重建：{reads} 个读口、{writes} 个写口、{bits}×{abits}{words}', { reads: patch.rdports.length, writes: patch.wrports.length, bits: patch.bits, abits: patch.abits, words: patch.words ? t(' / {count} 字', { count: patch.words }) : '' })
                : t('存储器重建失败'));
            }}
          />
        )}
        {dffPortsDlg && paperRef.current?.model.getCell(dffPortsDlg) && (
          <DffPortsModal
            cell={paperRef.current.model.getCell(dffPortsDlg)}
            onClose={() => { setDffPortsDlg(null); commit(); }}
            onApply={(patch) => {
              const rebuilt = reconfigureCell(dffPortsDlg, patch) as any;
              setDffPortsDlg(null);
              // 端口名从**重建出来的那颗器件**现取（不是弹窗自己算的文案）：这样这句反馈语
              // 说的就是画布上真的长出来的脚，用户能当场核对低有效那一脚有没有多出 ain。
              const ids = rebuilt && rebuilt.getPorts ? rebuilt.getPorts().map((p: any) => p.id).join(' ') : '';
              showToast(rebuilt
                ? t('寄存器已重建：{bits} 位、polarity={polarity}、端口 {ports}', { bits: patch.bits, polarity: JSON.stringify(patch.polarity), ports: ids })
                : t('寄存器重建失败'));
            }}
          />
        )}
        {fsmDlg && paperRef.current?.model.getCell(fsmDlg) && (
          <FsmTableModal
            cell={paperRef.current.model.getCell(fsmDlg)}
            onClose={() => setFsmDlg(null)}
            onApply={(patch) => {
              const rebuilt = reconfigureCell(fsmDlg, patch);
              setFsmDlg(null);
              showToast(rebuilt
                ? t('状态机已重建：{states} 个状态、{transitions} 条转移（初始 {init}）', { states: patch.states, transitions: patch.trans_table.length, init: patch.init_state })
                : t('状态机重建失败（器件类型不认识？）'));
            }}
          />
        )}
        {busDlg && (
          <BusWidthDialog
            mode={busDlg.type === 'BusGroup' ? t('合线器') : t('分线器')}
            total={busTotal} groupWidth={busGroupW}
            onTotal={setBusTotal} onGroupWidth={setBusGroupW}
            onApply={applyBusDialog}
            onClose={() => setBusDlg(null)}
          />
        )}
        {rebindDlg && (
          <RebindDialog
            cur={rebindDlg.cur}
            parts={gatesRef.current.map((g) => ({ name: g.name, folder: g.folder || '' }))}
            onPick={(name) => {
              // 68-1：只有真换绑成功才关窗；失败/实例已消失时保留对话框与失败脸（⛔ 无条件成功 toast）。
              if (rebindSubcircuitCell(rebindDlg.cellId, name)) setRebindDlg(null);
            }}
            onClose={() => setRebindDlg(null)}
          />
        )}
        {/* R101：输入 / 输出面板（与编译模式同一颗 IOPanel）。沙盒没有右侧栏容器，
            用画布内浮层承载，尺寸与配色与编译模式的侧栏面板一致。 */}
        {ioOpen && (
          <div style={{ position: 'absolute', top: 48, right: 10, bottom: 10, zIndex: 26,
            display: 'flex', pointerEvents: 'auto' }}>
            <IOPanel host={ioHost} open onClose={() => setIoOpen(false)} />
          </div>
        )}
        {/* R101：文件系统的两个弹窗（重命名 / 新建 / 删除确认）——与编译模式
            用的是同一对组件（PromptDialog / ConfirmDialog），样式天然一致 */}
        {exprGenOpen && (
          <ExprGenDialog
            onGenerate={(res, expr, asGate, watch) => {
              setExprGenOpen(false);
              if (asGate) {
                // R118：表达式直接存部件（上游 isIC 概念的本地化）+ 放实例
                try {
                  saveGateFromCellsToFolder(asGate, { cells: res.cells }, scopeRef.current);
                  refreshGates();
                  const g = customGateStore.list().find((x) => x.name === asGate);
                  if (g) placeCustomGate(g);
                  showToast(t('已存为部件「{name}」并放置实例', { name: asGate }));
                  setTimeout(() => zoomToFit(), 60);
                } catch (e) { showToast(t('存部件失败：{err}', { err: errorText(e) })); }
                return;
              }
              const wrap = document.querySelector('[data-sandbox-wrapper]');
              const r = wrap ? wrap.getBoundingClientRect() : { left: 400, top: 400, width: 600, height: 400 };
              if (insertCellsAt(res.cells, r.left + r.width / 2, r.top + r.height / 2, t('已生成表达式：{expr}', { expr }))) setTimeout(() => zoomToFit(), 60);
              // R343：OpenCircuits「Oscilloscope 输出选项」的本地化——生成后自动开底部波形面板，
              // 通道＝连线 netname 自动收集（sandboxWaveBridge），拨 Input 即见输出时序。
              if (watch) setWaveOpen(true);
            }}
            onCancel={() => setExprGenOpen(false)}
          />
        )}
        {fileBindingId && (() => {
          // doc 模式：活动文件是伪 SandboxFile（id='doc'，不在 sandboxStore）——
          // 直接用 activeFileRef.current 当 fb（confirm 后带 partBindings，重开对话框有初值）。
          const fb = docMode
            ? activeFileRef.current
            : sandboxStore.get(fileBindingId);
          if (!fb || fb.kind === 'gate') return null;
          // 扫文件 graphJson：Subcircuit 实例按 celltype 名聚合（含出现次数）
          const counts = new Map<string, number>();
          try {
            const j = JSON.parse(fb.graphJson || '{}');
            for (const c of (j.cells || [])) {
              if (c?.type === 'Subcircuit' && c.celltype) {
                counts.set(String(c.celltype), (counts.get(String(c.celltype)) || 0) + 1);
              }
            }
          } catch { /* 损坏档当空 */ }
          const celltypes = Array.from(counts.entries())
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => a.name.localeCompare(b.name));
          const partsAll = gatesRef.current;
          const autoMap: Record<string, string> = {};
          for (const ct of celltypes) {
            const ref = resolvePartRef(ct.name, dirOf(fb));
            if (ref) autoMap[ct.name] = ref.file.id;
          }
          return (
            <SandboxFileBindingDialog
              fileName={baseName(fb.name)}
              isPart={fb.role === 'part'}
              celltypes={celltypes}
              parts={partsAll}
              partSource={docMode ? () => (getPartFileSource()?.() ?? []) : undefined}
              autoMap={autoMap}
              initial={fb.partBindings || {}}
              onConfirm={(bindings) => {
                if (docMode) {
                  // 文档模式：伪文件不在 sandboxStore——绑定写回伪 activeFile.partBindings，
                  // 既有 effect（activeFile 变更 → gateSystem.setActivePartBindings）让它
                  // 本会话立即生效；再逐条经 doc.onBind 把「celltype→部件文件名」交给
                  // DocApp 暂存（会话 Map，合成 partSource 时优先排头；落盘持久化留宿主侧后续）。
                  setActiveFile((prev) => (prev && prev.id === fb.id ? { ...prev, partBindings: bindings } : prev));
                  const src = getPartFileSource()?.() ?? [];
                  for (const [ct, fid] of Object.entries(bindings)) {
                    const f = src.find((x) => x.id === fid) ?? sandboxStore.get(fid);
                    if (f) docRef.current?.onBind?.(ct, f.name);
                  }
                  showToast(t('已保存「{name}」的绑定（文档模式：本会话内生效）。', { name: baseName(fb.name) }));
                } else {
                  sandboxStore.setPartBindings(fb.id, bindings);
                  if (activeFileRef.current?.id === fb.id) setActivePartBindings(bindings);
                  syncAfterFsOp();
                  showToast(t('已保存「{name}」的绑定，重新打开文件后生效。', { name: baseName(fb.name) }));
                }
                setFileBindingId(null);
              }}
              onCancel={() => setFileBindingId(null)}
            />
          );
        })()}
      </div>

      {menu && (
        <ContextMenu x={menu.x} y={menu.y} title={menu.title} menuId={menu.menuId} items={menu.items} onClose={() => setMenu(null)} />
      )}
      </div>
    </div>
  );
}

export default SandboxCanvas;
