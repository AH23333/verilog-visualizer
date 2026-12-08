// 编译画布应用 —— App.tsx 瘦身后的电路视图残体（片 5「全面原生」终态）。
//
// 旧 React 全功能 UI（菜单栏/文件面板/TabBar/命令面板/设置面板/PROBLEMS/首页）整体退役：
//  · 文件管理归 VS Code 原生 Explorer，入口只剩画布；
//  · 编译由宿主推送（.v 编辑器标题栏「编译并查看电路」→ `{vvh:'push', op:'compile'}`）；
//  · 问题/日志由桌面诊断区显示，同时发布到 VS Code workbench；
//  · 仿真控制/导出/复制到沙盒归画布内工具条与扩展命令；
//  · 配置归 contributes.configuration：启动拉一次 getConfig，configChanged 推送后重拉。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Cpu, TriangleAlert, ArrowLeft, Files } from 'lucide-react';
import Canvas from '../components/Canvas';
import type { CanvasHandle } from '../components/Canvas';
import ContextMenu from '../components/ContextMenu';
import type { ContextMenuItem } from '../components/ContextMenu';
import SandboxExpandModal from '../components/SandboxExpandModal';
import InputPanel from '../components/InputPanel';
import WaveformPanel from '../components/WaveformPanel';
import ChatPanel from './ChatPanel';
import SettingsDock from './SettingsDock';   // R200／#120 前半：只读那张"设置与姿态"脸＋它的入口（文档画布挂同一颗）
import SnapshotEntry from '../components/SnapshotEntry';   // R297／#195：那颗「上一版」（.djs 页早有・这张画布直到今天才长出来）
import { useSnapshots } from '../hooks/useSnapshots';      // R297：列版／退回那套状态的一份主人（⛔ 在两页各写一遍）
import HomeLink, { homeLinkVisible } from '../components/HomeLink';
import CanvasToolbar from './CanvasToolbar';
import { t } from '../i18n';   // i18n：中文原文即键（I18N_DESIGN §二）
import { onCanvasCmd } from '../app/ideBus';   // R401／I4：命令面板业务颗的接收缝
import { errorText } from '../app/errorText';
import { onFsTick } from '../app/externalChange';   // ⑧-2：watch 拍广播（fsChanged 单腿的 webview 内总线）
import { createAutoRecompile, type AutoRecompileHandle } from './autoRecompile';   // ⑧-2：保存→自动重编译的闸
import { contentDigest } from '../../shared/compileClosure';   // R633：快路指纹（digestDisk 接线用）
import { useHostCompile, type CompileJob } from './useHostCompile';
import { settingsStore } from '../store/settingsStore';
import { buildViewJson } from '../lib/verilog';
import { getHost, hostFire, hostId, type HostConfig } from '../lib/host/host';
import { srcParam, isDesktopShell, bridgeListDocs, bridgeReadSources, bridgeReadSource, bridgeReadAnyText } from '../lib/host/desktop';   // isDesktopShell：R344 AI 面双门控（用户硬尺②：扩展 webview 里⛔ 渲染）
import { compileSourceViaBridge } from '../lib/bridgeCompile';
import { notifyReady, getVsCodeApiOrNull } from '../lib/host/vscodeHost';
import {
  COMPILE_COPY_TO_SANDBOX, copyCompileCanvasToSandbox, waitCompiledCircuit,
  parseCanvasPush, canvasPushReply, type ParsedCanvasPush, type CanvasAck,
} from './canvasCommands';
import { exportSVG, exportCircuitJSON, exportNetlistVerilog, type ExportOutcome } from '../lib/exportUtils';
import { collectToFiles, stripBoundInlineJson, setBindingPolicy } from '../lib/gateSystem';
import { mountProjectPartSource, type MountedPartSource } from './partSourceMount';   // R465／#202 层1
import { collectLegacyItems, markLegacyMigrated, dismissLegacyMigration } from './legacyMigration';
import { useVscodeTheme } from '../hooks/useVscodeTheme';
import { useTransientNote } from '../hooks/useTransientNote';   // G15（R523·22 号档）：格内瞬时注行唯一实现——⛔ 再手搓第六颗
import { showNotice } from '../app/notice';   // G15：sticky/action 臂改壳级 noticeService（SandboxCanvas 同款）
import type { NoticeHandle } from '../app/noticeService';   // 句柄类型（notice.ts 只转出口不转这颗类型）
import PartSearchDialog from '../components/PartSearchDialog';
import { partSearchRegistry, isCanvasFindKey } from '../lib/partSearch';
import { SIM_SPEED_DEFAULT_MS } from '../lib/simClock';   // R502-C：速度量纲共享表（两模式默认同值 10ms）

const DEFAULT_SPEED_MS = SIM_SPEED_DEFAULT_MS;

/** 宿主回执上行：两壳共用 acquireVsCodeApi().postMessage（桌面壳垫片同一条）；
 *  拿不到通道时静默跳过回执，⛔ 抛异常（浏览器预览 / 无头环境）。 */
function postCanvasAck(reply: CanvasAck): void {
  try { getVsCodeApiOrNull()?.postMessage(reply); } catch { /* 无宿主通道：静默 */ }
}

/**
 * R466（用户验收①⑥）：embedded＝壳内面板挂载（IdeShell CanvasPanel 递）——画布自带的
 * 浮动 AI 球（agent-entry→ChatPanel）与设置浮钮（SettingsDock）是**独立画布页**（index.html
 * 那扇）的脸；进壳后 AI 走壳 AI 面板（活动栏/「查看」菜单/命令面板三路同一颗）、设置走顶部
 * 菜单（文件▸设置 Mod+,）与活动栏齿轮菜单——⛔ 浮球/浮钮回潮。独立页不传＝两脸照旧
 * （活闸 boot marker settings-entry 与 tauriMirror 的 agent-entry 源钉两不误）。
 */
export default function CanvasApp({ paneActive, embedded = false, compileNonce, onOpenSourcePicker }: { paneActive?: boolean; embedded?: boolean; compileNonce?: number; onOpenSourcePicker?: () => void } = {}) {
  const theme = useVscodeTheme();
  const canvasRef = useRef<CanvasHandle>(null);
  const canvasContainerRef = useRef<HTMLDivElement>(null);

  // ---- 宿主配置（编译选项缓存于 App 级；沙盒项经 applyHostConfig 落 settingsStore）----
  const cfgRef = useRef<HostConfig | null>(null);

  const { compiling, circuitJson, srcFileMap, netlistVerilog, problems, yosysLog, restored, compile, cancelCompile } = useHostCompile();
  const [entryName, setEntryName] = useState('circuit');
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  useEffect(() => { if (problems.length) setDiagnosticsOpen(true); }, [problems]);
  const errorCount = problems.filter((problem) => problem.severity === 'error').length;

  // ---- 仿真控制（App.tsx L104-137 同名状态的残体）----
  const [simPaused, setSimPaused] = useState(false);
  const simPausedRef = useRef(simPaused);
  simPausedRef.current = simPaused;
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);
  const [debugTick, setDebugTick] = useState(0);
  const [waveOpen, setWaveOpen] = useState(false);
  const [inputsOpen, setInputsOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [snapReserve, setSnapReserve] = useState(56);   // R934：工具条给「上一版」让出的净空，按实宽回填
  const onSnapWidth = useCallback((w: number) => setSnapReserve(Math.ceil(w) + 16), []);
  const [homeReserve, setHomeReserve] = useState(72);   // R935：工具条给「‹ 首页」让出的左净空，按实宽回填
  const onHomeWidth = useCallback((w: number) => setHomeReserve(Math.ceil(w) + 16), []);
  const [waveEpoch, setWaveEpoch] = useState(0);
  const waveGetChannels = useCallback(() => canvasRef.current?.getWaveChannels() ?? [], []);
  const waveGetSample = useCallback(() => canvasRef.current?.getWaveSample() ?? null, []);

  // ---- 层级钻取 + 只读子部件预览（App.tsx L114-125 同构）----
  const [viewPath, setViewPath] = useState<string[]>([]);
  const [previewSub, setPreviewSub] = useState<{ circuit: any; name: string } | null>(null);
  // R667vi：预览层的 Esc 归 SandboxExpandModal 自己的 `useEscapeClose`（已接入全场台账）。
  // 旧形这里另挂一颗 window keydown：后开的快速输入/命令面板在上时，弹窗按台账让路后
  // 这颗无守卫监听仍会把预览一起关掉——一颗 Esc 两处动手。

  // ---- Ctrl+F 部件搜索：挂载点随旧 React 壳退役过一次（源仍由 Canvas 注册在 partSearchRegistry，
  // 只是没人再开过这颗弹窗——r135-part-search-gate 的 [c1] 就是钉这一格的）。
  //  分流判定＝isCanvasFindKey（partSearch.ts 主人——用户裁决在档：画布聚焦＝部件搜索；编辑器聚焦＝
  //  Monaco 自己吃〔stop propagation〕；paneActive=false＝本格不在活动 ⛔ 全窗口拦抢别格的枪）。----
  const [partSearchOpen, setPartSearchOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      // R830：右键菜单写着「适应窗口 Shift+F」，独立画布此前没有这颗键——补齐（只在画布活动格吃）。
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'f') {
        if (!paneActive) return;
        const tag = t?.tagName ?? '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || t?.isContentEditable) return;
        e.preventDefault();
        canvasRef.current?.fitToWindow();
        return;
      }
      if (!isCanvasFindKey({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, targetTag: t?.tagName ?? null }, paneActive)) return;
      e.preventDefault(); setPartSearchOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paneActive]);

  const viewJson = useMemo(() => buildViewJson(circuitJson, viewPath), [circuitJson, viewPath]);  // 新编译（circuitJson 换代）→ 回到顶层模块
  useEffect(() => { setViewPath([]); }, [circuitJson]);
  // 显示中的电路变了（重编译/钻取）→ 清空波形历史
  useEffect(() => { setWaveEpoch((e) => e + 1); }, [viewJson]);

  // ---- 轻量提示条（旧 status bar message 的残体：引擎被坏线停了、复制落盘反馈等）----
  // G15（R523·22 号档）收编：transient 臂走 useTransientNote（格内瞬时注行唯一实现，
  // ⛔ 再手搓第六颗计时器）；sticky/action 臂（导出成功「打开所在目录」、引擎报错）
  // 改壳级 noticeService——「action/sticky 只显式覆盖」口径（N2）取代旧 flash() 换条
  // 顺带清掉 sticky 条及其按钮的手搓互吞。
  const { note: noticeLine, flashNote: flash, clearNote: clearNoticeLine } = useTransientNote(6000);
  // 画布右键菜单（openCanvasMenuAt 填充，ContextMenu 点外/Esc 自关）
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);
  // 「未启动仿真」sticky 臂的 noticeService 句柄（running 恢复时按它撤——句柄可撤销与 quickInput 同范式）
  const simStopNoteRef = useRef<NoticeHandle | null>(null);
  useEffect(() => {
    if (restored) return;   // R202 束2：起手还原的是上次会话的留档，「这份源码没能编译」⛔ 跟着上屏（源码可能早已改好）
    const error = problems.find((problem) => problem.severity === 'error');
    if (error) flash(t('这份源码没能编译：') + error.message.slice(0, 220));
  }, [problems, restored, flash]);

  // ---- 启动：拉一次宿主配置（初始 getConfig → applyHostConfig + 缓存编译选项）----
  useEffect(() => {
    let alive = true;
    getHost().then((h) => h.getConfig()).then((cfg) => {
      if (!alive) return;
      cfgRef.current = cfg;
      settingsStore.applyHostConfig(cfg);
      setBindingPolicy(cfg.bindings?.policy);          // R146 strict：嵌套部件解析不吃同名兜底（与宿主编译侧同语义）
      if (typeof cfg?.sandbox?.simSpeedMs === 'number') setSpeedMs(cfg.sandbox.simSpeedMs);
    }).catch((e) => console.warn('Failed to load config', e));
    return () => { alive = false; };
  }, []);

  // ---- 就绪握手：首编译推送会被丢（webview 没装载完，真机实测＝"还没有电路"）——
  //      挂载完发 ready，宿主补推挂起的编译单（compilePanel.flushPendingCompile）----
  useEffect(() => { notifyReady(); }, []);

  // ---- 编译推送（fresh build 起跑：暂停态复位，与旧 tryCompileAll 成功路径同语义）----
  const runCompileJob = useCallback((job: CompileJob | (() => Promise<CompileJob>), sourceName = 'circuit') => {
    if (typeof job !== 'function' && (!job || !Array.isArray(job.files))) return;
    setEntryName(typeof job === 'function' ? sourceName : job.entryName || 'circuit');
    setPreviewSub(null);
    setSimPaused(false);
    clearNoticeLine();   // G15：transient 臂清位（sticky/service 臂按自家口径——⛔ 手搓互吞）
    void compile(job, cfgRef.current?.compile?.topModule, sourceName);
  }, [compile, clearNoticeLine]);

  // ---- R164 桌面壳自取源编译：URL 带 `?src=` ⇒ 画布自己算闭包 ----
  // `{vvh:'push',op:'compile'}` 只有 VS Code 的编译面板会发（那颗按钮长在 .v 编辑器标题栏），
  // 桌面壳⛔ 那颗按钮 ⇒ 独立桌面上"编译 Verilog"从没发生过。引擎与 VS Code 侧是同一颗
  // （`shared/compileClosure.ts`），fs 换成宿主文件桥两颗 RPC；`?src=` 缺席＝这条支路整条不走，
  // 所以 VS Code 壳（宿主推单）与浏览器宿主（`#sb`，⛔ 桥）两条码⛔ 受影响。
  const selfSrc = srcParam();
  const runSelfCompile = useCallback(() => {
    if (!selfSrc) return;
    runCompileJob(async () => {
      // 顶层名现拉一次配置：开机那次 getConfig 可能还没回来，⛔ 拿 cfgRef 的 null 当"用户没指定"
      const cfg = await getHost().then((h) => h.getConfig()).catch(() => cfgRef.current);
      return compileSourceViaBridge(selfSrc, cfg);
    }, selfSrc);
  }, [selfSrc, runCompileJob]);
  // R473（#202 用户报障④）：compileNonce 进 deps——「编译并查看电路」在**同一颗源**上再按
  // （retarget 不换 key＝不重挂＝旧形连闭包都不重算）时， IdeShell openCanvas 每次派发新 nonce
  // 强制这一拍重跑：绑定表改没改、源码动没动，按下去都现算现判（⛔ 旧图旧错挂着冒充编译结果）。
  useEffect(() => { if (selfSrc) void runSelfCompile(); }, [selfSrc, compileNonce]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---- ⑧-2：桌面壳「保存 → 自动重编译」（用户裁决补的通路；扩展壳先例＝compilePanel.recompileOnSave）。
  //      事件源＝fsChanged 单腿（R371 watcher：壳内保存落盘与外部改盘都经它＝裁决的"含外部改动重载"）。
  //      三闸+指纹住 autoRecompile.ts（纯逻辑、单测真跑）；这里只接线。
  //      扩展壳⛔ 走这条（宿主侧 recompileOnSave 已有一腿＝双触发）；browser 宿主无 watcher，天然零拍。----
  const compilingRef = useRef(false);
  const autoRecompileRef = useRef<AutoRecompileHandle | null>(null);
  useEffect(() => {
    compilingRef.current = compiling;
    if (!compiling) autoRecompileRef.current?.onCompileEnd();   // 闸2 落沿：攒着的补跑
  }, [compiling]);
  useEffect(() => {
    if (!selfSrc || !isDesktopShell()) return;
    const handle = createAutoRecompile({
      isOn: () => getHost().then((h) => h.getConfig()).then((c) => c.compile?.autoRecompile ?? true).catch(() => true),
      isCompiling: () => compilingRef.current,
      recompute: async () => {
        const cfg = await getHost().then((h) => h.getConfig()).catch(() => cfgRef.current);
        return compileSourceViaBridge(selfSrc, cfg).catch(() => null);
      },
      push: (job) => runCompileJob(job, selfSrc),
      // R633 快路／R635 修接线：源文件行走 bridgeReadSources；**绑定维走 getAllBindings 快照**——
      // .verilogviz.json 不在 readSources 射程（protocol.rs is_bridge_readable 只认编译域源/部件/.djs，
      // 定罪①：meta 行恒 null＝绑定改动 digest 恒等＝快路假跳）。定罪②：闭包 bindingsFor 是
      // **每文件按自身目录链**取表（compileClosure bindCache 逐目录），单问入口一条链盖不住深层
      // 层级表——按闭包行的目录去重逐颗快照（与全量同数量的链 RPC＝口径等价）。
      digestDisk: async (paths) => {
        const got = await bridgeReadSources(paths).catch(() => null);
        if (!got) return null;
        const entries = paths.map((name) => ({ name, content: got.get(name) ?? null }));
        const dirs = [...new Set(paths.map((p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')))];
        const h = await getHost().catch(() => null);
        if (!h) return null;
        for (const d of dirs) {
          const tbl = await h.getAllBindings(d ? `${d}/_` : '_').catch(() => null);
          entries.push({ name: `bindings@${d || '.'}`, content: tbl === null ? null : JSON.stringify(tbl) });
        }
        return contentDigest(entries);
      },
    });
    autoRecompileRef.current = handle;
    const off = onFsTick(() => handle.tick());
    return () => { off(); handle.dispose(); autoRecompileRef.current = null; };
  }, [selfSrc, runCompileJob]);

  // ---- R465／#202（部件绑定全链·层1）：编译画布挂**工程 .djs 部件源** ----
  // 断点形状：这张画布此前从不调 setPartFileSource ⇒ resolvePartRef 恒回落 sandboxStore.list()
  // （localStorage 旧档）⇒ 工程 .djs 永远不在源里，「复制到沙盒」的 stripBoundInlineJson
  // 从此剥不动内嵌快照（partExists 恒 false）。与 doc 模式的差异：编译画布没有 doc init
  // 推送，部件源要**自己拉**——清单/正文/roles/绑定表全走宿主桥（⛔ localStorage 兜底），
  // 映射吃 docPartSource.makePartSource 先例（同一颗，⛔ 两处各抄）。挂载/换源（activeFile
  // 的同位物＝?src）各一拍；dispose 走 identity 比对（partSearchRegistry.unregister 同款纪律
  // ——工作台同窗双格下后挂的 doc 格源⛔ 被误摘）。扩展壳没有 readSources/readAnyText 臂＝
  // 逐颗兜底/缺省 part（桥面缺席的诚实降级，⛔ 编数据）。----
  const partSourceRef = useRef<MountedPartSource | null>(null);
  useEffect(() => {
    let dead = false;
    mountProjectPartSource({
      listDocs: () => bridgeListDocs(),
      readSources: (paths) => bridgeReadSources(paths),
      readText: async (rel) => (await bridgeReadSource(rel)).content,
      readMetaTable: async (rel) => (await bridgeReadAnyText(rel)).content,
      getAllBindings: async (d) => (await getHost()).getAllBindings(d),
    }, selfSrc ?? undefined)
      .then((m) => { if (dead) m.dispose(); else partSourceRef.current = m; })
      .catch((e) => console.warn('Failed to mount project part source', e));   // 无壳环境＝回落沙盒旧档（原行为）
    return () => { dead = true; partSourceRef.current?.dispose(); partSourceRef.current = null; };
  }, [selfSrc]);

  // ---- R297／#195 后半：这张画布也给出「上一版」（`.djs` 那页 R289 就有，`.v` 这边直到今天） ----
  // 网早就罩在 .v 上：agent 走 `fs.writeTextFile` 改源码时，写前那一份本来就被留在 `.vv/snapshots/`，
  // R294 还让回包说出第几版——可那张脸只有颗按钮长在文档画布角上。误覆盖之后桌面用户原来的出路
  // 是去开那份 .v 的文本编辑器⛔ 是就地按回去（＝「程序知道 ⇄ 用户用得着」中间那半没接上）。
  // 退完为什么⛔ 等"盘上那一份自己飘上屏"：这张画布的正文由画布现读（不像 doc 有宿主重推 init），
  // 所以退回那一枪的下一拍就是重新编译一遍。
  const snap = useSnapshots(() => selfSrc ?? undefined, {
    notOnDisk: t('这份源码还没落到盘上，因此没有上一版可退。'),
    onRestored: () => runSelfCompile(),
  });

  // ---- 导出（落盘统一走 host.saveExportFile；取消是正常下落，⛔ 报成错）----
  // 宿主交回**落点**（R166）：人面两壳都是原生另存框（桌面＝§4#2 下半颗 R211 落地），用户自己挑的
  // 下落 ⇒ 句子只报事实（"已导出：<落点>"），⛔ 再替用户断言"在工程目录里"（挑到工程外＝那句话会说谎）。
  const entryBase = entryName.replace(/\.(v|sv|vh)$/i, '') || 'circuit';
  const reportExport = useCallback((r: ExportOutcome) => {
    if ('savedAs' in r) {
      // 导出成功的告示条长住＋带「打开所在目录」（R212·§4#2 收尾·一键开目录）：
      // 桥上⛔ 传路径（落点只在宿主手里）；浏览器档（hostId 'browser'）没有系统文件管理器＝不长钮。
      // G15（R523）：sticky/action 臂走壳级 noticeService（队列不互吞、点击即关＝旧
      // data-canvas-notice 手搓 sticky 的「flash 换条清按钮」病根摘除，SandboxCanvas 同款）。
      showNotice(
        t('已导出：{path}', { path: r.savedAs })
          // R299／#192：另存框里挑中一份已存在的档＝覆盖，那份旧文被写前快照网留下了——不说，用户就
          // 永远不知道自己刚弄丢过什么（`snapshot` 那颗键从 R284 起在回包里，直到今天才有人念）。
          + (r.snapshot !== null ? t('（覆盖了那份档，旧文留在第 {n} 版）', { n: r.snapshot }) : ''),
        {
          sticky: true,
          action: hostId() === 'vscode' ? {
            label: t('打开所在目录'),
            run: () => {
              getHost().then((h) => h.revealLastExport()).catch((e) =>
                flash(t('打开所在目录失败：{msg}', { msg: errorText(e, 140) })));
            },
          } : undefined,
        });
      return;
    }
    if (r.notSaved === 'noCircuit') flash(t('画布上没有电路可导出。'));
    else if (r.notSaved === 'cancelled') flash(t('导出已取消（没有写文件）。'));
    else flash(t('导出失败：') + String(r.why || '').slice(0, 140));
  }, [flash]);
  const doExportSvg = useCallback(() => {
    void exportSVG(canvasContainerRef.current, entryBase).then(reportExport);
  }, [entryBase, reportExport]);
  const doExportJson = useCallback(() => {
    void exportCircuitJSON(circuitJson, entryBase).then(reportExport);
  }, [circuitJson, entryBase, reportExport]);
  const doExportNetlist = useCallback(() => {
    void exportNetlistVerilog(netlistVerilog, entryBase).then((r) => {
      if ('notSaved' in r && r.notSaved === 'noCircuit') { flash(t('这份编译没有产出综合网表，无法导出。')); return; }
      reportExport(r);
    });
  }, [netlistVerilog, entryBase, reportExport, flash]);

  // ---- 新协议层：宿主 push（带 cmd）→ 编译画布已有能力 ----------------------
  // 只映射本组件真有的能力；simReset / exprGenerate 编译画布没有（只读渲染、无表达式
  // 生成器），返回 false ⇒ 带 id 时回 ok:false（诚实拒单，⛔ 静默让宿主等超时）。
  const runCanvasPush = useCallback((p: ParsedCanvasPush): boolean => {
    switch (p.cmd) {
      case 'simToggle': setSimPaused((v) => !v); return true;
      case 'simStep': canvasRef.current?.stepOnce(); return true;
      case 'simSpeed': {
        const ms = p.args.ms;
        if (typeof ms === 'number') setSpeedMs(ms);   // parse 已保证 1..2000 有限数
        return true;
      }
      case 'simWave': setWaveOpen((v) => !v); return true;
      case 'simInputs': setInputsOpen((v) => !v); return true;
      case 'exportSvg': doExportSvg(); return true;
      case 'exportJson': doExportJson(); return true;
      case 'exportNetlist': doExportNetlist(); return true;
    }
    return false;
  }, [doExportSvg, doExportJson, doExportNetlist]);

  // ---- 复制到沙盒（B2）：主电路 + 全部子部件递归固化成 `folder/*.djs` 一批落工作区，
  //      子模块实例按 celltype 名绑定（同文件夹解析）——用户按钮与 MCP 共用同一颗 ----
  // R629：circuitJson 改吃 ref 镜像——MCP copy 指令在「等出图」窗口结束后才收集，
  // 若还按 useCallback 闭包旧值，等待白等（闭包定格的仍是 null）。
  const circuitJsonRef = useRef(circuitJson);
  useEffect(() => { circuitJsonRef.current = circuitJson; }, [circuitJson]);
  const copyCompileToSandbox = useCallback(() => {
    return copyCompileCanvasToSandbox(entryBase, `${entryBase}_sandbox`, {
      getGraphJson: () => canvasRef.current?.getGraphJson(),
      hasCompiledCircuit: () => Boolean(circuitJsonRef.current),
      collectParts: () => collectToFiles(circuitJsonRef.current, entryBase),   // elk 坐标固化（0.4-0.8s/个）
      stripInlineJson: (graphJson) => stripBoundInlineJson(graphJson, entryBase), // 内嵌快照剥离（单一真源）
      writeFiles: async (files) => (await getHost()).copyToSandbox(files),
    });
  }, [entryBase]);

  const handleCopyToSandbox = useCallback(async () => {
    const result = await copyCompileToSandbox();
    if (!result.ok) {
      flash(result.reason === 'no-compiled-circuit'
        ? t('先编译出电路，再复制到沙盒。')
        : t('复制到沙盒失败：') + result.message.slice(0, 80));
      return;
    }
    flash(t('已复制到沙盒文件夹「{folder}/」：主电路 + {count} 个子部件，双击即可编辑。', { folder: entryBase, count: result.written.length - 1 }));
  }, [copyCompileToSandbox, entryBase, flash]);

  // R401／I4：命令面板的业务颗经 ideBus 广播到这里（compile 走"没有编译输入"的诚实拒单——
  // 真源推送那路带 files，面板这颗只重放最近一次；sim/export 直接吃现成 handler）。
  useEffect(() => {
    const off = onCanvasCmd((cmd) => {
      // UI-33/34：非活动画布格不接全局命令——否则在沙盒/源码格按 F7 会把后台编译画布也推一拍。
      if (paneActive === false) return;
      switch (cmd) {
        case 'compile':
          if (!lastJobRef.current) { flash(t('没有编译输入——先在 .v 编辑器里点「编译并查看电路」。')); return; }
          runCompileJob(lastJobRef.current);
          break;
        case 'simToggle': setSimPaused((p) => !p); break;
        case 'simStep':
          // 与工具条 F7 同口径：运行态不单步（全局命令也不得绕开暂停前提）。
          if (!simPausedRef.current) return;
          canvasRef.current?.stepOnce();
          break;
        case 'exportSvg': doExportSvg(); break;
        case 'exportJson': doExportJson(); break;
        case 'exportNetlist': doExportNetlist(); break;
        case 'auditBindings':
          // backlog §2 尾巴：编译画布真没有部件绑定可审——诚实拒单（⛔ 无声 ack 骗过命令回执）。
          flash(t('编译画布没有部件绑定可审——请在电路文档画布里发起审计。'));
          break;
      }
    });
    return off;
  }, [paneActive, runCompileJob, doExportSvg, doExportJson, doExportNetlist, flash]);

  // ---- B1：旧版 localStorage 档（fileStore/sandboxStore）→ 工作区真文件的一次性迁移 ----
  const [legacyItems, setLegacyItems] = useState(() => collectLegacyItems());
  const handleMigrateLegacy = useCallback(async () => {
    try {
      const written = await (await getHost()).importLegacyData(legacyItems);
      // 墓碑按**真落盘的那批**的名字分半颗封（⛔ 拿请求当结果：一颗都没落时⛔ 封档）
      markLegacyMigrated(written);
      setLegacyItems([]);
      flash(t('已把 {count} 个旧档落成工作区文件（重名的自动加了编号）。', { count: written.length }));
    } catch (e) {
      flash(t('迁移失败：') + String((e as Error)?.message || e).slice(0, 80));
    }
  }, [legacyItems, flash]);
  // R788：迁移条卸下（「迁移到工作区」/「不再提示」）后焦点掉回 body——按 R773 同款纪律，
  // 只在焦点确已落 body 时交回工具栏第一颗可用按钮，⛔ 抢用户正点去的地方。
  const hadLegacyRef = useRef(false);
  useEffect(() => {
    if (legacyItems.length > 0) { hadLegacyRef.current = true; return; }
    if (!hadLegacyRef.current) return;
    hadLegacyRef.current = false;
    const raf = requestAnimationFrame(() => {
      const ae = document.activeElement;
      if (ae && ae !== document.body && ae !== document.documentElement) return;
      canvasContainerRef.current
        ?.querySelector<HTMLButtonElement>('[data-testid="source-recompile"], [data-testid="sim-pause-toggle"], [data-tool="export"]')
        ?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [legacyItems]);

  const lastJobRef = useRef<CompileJob | null>(null);   // R401／I4：面板 compile 颗重放最近一次真源推送
  // ---- 宿主单向推送（compile/sim/export/configChanged）----
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const d = ev.data as {
        vvh?: string; op?: string; action?: string; format?: string;
      } & Partial<CompileJob> | undefined;
      // 新协议层：带 cmd 的宿主 push → 执行 + 回执。旧包（无 cmd）parse 恒返回 null，
      // 落回下面的旧 switch，⛔ 破坏既有 op:'compile'|'sim'|'export'|'configChanged' 行为。
      const p = parseCanvasPush(d);
      if (p) {
        // R502 A1：canvas 点名了另一类画布（sandbox）＝这发不归本画布——静默跳过（⛔ 执行也 ⛔ 回执，
        // 等的人只收对家那一发；点名 compile 的照常走下面的执行＋回执）。
        if (p.args.canvas === 'sandbox') return;
        if (p.cmd === COMPILE_COPY_TO_SANDBOX) {
          if (p.args.canvas !== 'compile') {
            if (p.id !== undefined) {
              postCanvasAck(canvasPushReply(p, false, { reason: 'compile-canvas-required' }, 'compile'));
            }
            return;
          }
          // R629：compile.compileAndShow 火忘＋wasm 秒级出图——agent 两枪连发必撞「没电路」。
          // 画布先 bounded 等出图（ready 才收集；compile-failed/no-job 如实拒且带可行动文案）。
          void (async () => {
            const wait = await waitCompiledCircuit({
              hasCircuit: () => Boolean(circuitJsonRef.current),
              isCompiling: () => compilingRef.current,
              // R629 二修（幕 F 实锤）：桌面壳 compileAndShow＝只换格（open rel），出图靠画布
              // **自取源编译**（selfSrc 路・⛔ 经 lastJobRef）——判据只吃 lastJobRef＝自编译路
              // 永远误判 no-job（回归由幕 F 抓到：mux/reg 走旧码侥幸，encap 编译慢当场撞脸）。
              hasJob: () => Boolean(lastJobRef.current || selfSrc),
            });
            const result = wait === 'ready'
              ? await copyCompileToSandbox()
              : {
                  ok: false as const,
                  reason: wait === 'compile-failed' ? 'copy-failed' as const : 'no-compiled-circuit' as const,
                  message: wait === 'compile-failed'
                    ? '编译已结束但没出电路——看 Problems/编译日志（host.compileLogSnapshot）修源码后重编。'
                    : wait === 'wait-budget'
                      ? '等了 25s 电路还没出（大工程编译慢或画布在后台）——稍后重发 host.copyToSandbox 即可。'
                      : '还没有编译任务——先 compile.compileAndShow(path) 再复制。',
                };
            if (p.id === undefined) return;
            postCanvasAck(canvasPushReply(p, result.ok, result.ok
              ? { written: result.written }
              : { reason: result.reason, message: result.message }, 'compile'));
          })();
          return;
        }
        const ok = runCanvasPush(p);
        if (p.id !== undefined) {
          postCanvasAck(canvasPushReply(p, ok, ok ? {} : { reason: 'unsupported on compile canvas' }, 'compile'));
        }
        return;
      }
      if (!d || d.vvh !== 'push') return;
      switch (d.op) {
        case 'compile':
          lastJobRef.current = { files: (d.files as any) || [], topModule: d.topModule || '', entryName: d.entryName || 'circuit', bindingErrors: (d.bindingErrors as any) || undefined, bindingAnchors: (d.bindingAnchors as any) || undefined } as CompileJob;
          runCompileJob(lastJobRef.current);
          break;
        case 'sim':
          if (d.action === 'togglePause') setSimPaused((p) => !p);
          else if (d.action === 'stepOnce') canvasRef.current?.stepOnce();
          break;
        case 'export':
          if (d.format === 'svg') doExportSvg();
          break;
        case 'configChanged':
          getHost().then((h) => h.getConfig()).then((cfg) => {
            cfgRef.current = cfg;
            settingsStore.applyHostConfig(cfg);
            setBindingPolicy(cfg.bindings?.policy);
            if (typeof cfg?.sandbox?.simSpeedMs === 'number') setSpeedMs(cfg.sandbox.simSpeedMs);
          }).catch((e) => console.warn('Failed to refresh config', e));
          break;
        case 'bindingsChanged':
          // R465／#202：绑定表被写（画布落表/固化/手编）→ 部件源的排头序跟着重拉一拍
          // （DocApp 对同一推送重灌 bindMap 的同族消费口；refresh 自吞错＝⛔ 炸编译面）。
          void partSourceRef.current?.refresh();
          break;
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [runCompileJob, doExportSvg, runCanvasPush, copyCompileToSandbox, selfSrc]);

  // ---- Canvas 回调（App.tsx L618/713/761/771 同名残体）----
  const handleCanvasError = useCallback((msg: string) => {
    console.warn('[Canvas]', msg);
    // G15：sticky 臂走 noticeService（点击即关；⛔ 自动消失——引擎报错这件事必须被看见）
    showNotice(msg, { sticky: true, severity: 'warn' });
  }, []);

  const handleCanvasRunningChange = useCallback((running: boolean) => {
    if (running) {
      // 引擎报"在跑"就抹掉"没起来"的提示；编译错误不归这里管（在 Problems 里）
      if (simStopNoteRef.current) { simStopNoteRef.current.dismiss(); simStopNoteRef.current = null; }
    } else {
      if (simStopNoteRef.current) simStopNoteRef.current.dismiss();
      simStopNoteRef.current = showNotice(t('电路存在悬空/成环的连线——未启动仿真。'), { sticky: true, severity: 'warn' });
    }
  }, []);

  const handleSourceJump = useCallback((srcName: string, line: number) => {
    const fileName = srcFileMap[srcName];
    if (!fileName) return; // 没有源码位置映射，无处可跳
    hostFire('Failed to jump to source', (h) => h.jumpToSource(fileName, line));
  }, [srcFileMap]);

  const handleCanvasReady = useCallback(() => { /* 代码→电路高亮的入口随 CodeEditor 退役 */ }, []);

  const hasCircuit = !!circuitJson;

  // ---- 画布右键菜单（旧 App.tsx openCanvasMenuAt 恢复，2026-10-14）----
  // 旧编译画布菜单项清单（git HEAD:src/App.tsx openCanvasMenuAt）：
  //   ↵ Enter <celltype>（命中可钻取子电路时）／放大／缩小／适应窗口／重置缩放／
  //   导出 SVG／导出电路 JSON／导出综合网表／编译／导入 Verilog 文件...
  // 取舍：
  //   · 编译 → 宿主推送（.v 编辑器标题栏），本地无编译入口，随旧 UI 退役；
  //   · 导入 Verilog 文件 → 文件管理归 VS Code Explorer，退役；
  //   · 「删除选中」→ CanvasHandle 没有 removeSelected/deleteSelected API
  //     （编译画布是 digitaljs 只读渲染，无选中/删除语义），无从挂接，跳过；
  //   · 「复制到沙盒」→ 残体 CanvasApp 已有 handleCopyToSandbox，补进菜单。
  const openCanvasMenuAt = useCallback((x: number, y: number) => {
    if (!hasCircuit) return;
    const cell = canvasRef.current?.probeCellAt(x, y);
    const drillItems: ContextMenuItem[] = (cell?.drillable && cell.celltype)
      ? [
          { label: `↵ Enter ${cell.celltype}`, action: () => setViewPath((p) => [...p, cell.celltype]) },
          { label: '---', disabled: true, action: () => {} },
        ]
      : [];
    setContextMenu({
      x, y,
      items: [
        ...drillItems,
        // 视图那一组与沙盒画布菜单同序同词（放大/缩小/适应窗口/重置缩放）
        { label: t('放大'), hint: 'Ctrl+滚轮', action: () => canvasRef.current?.zoomBy(1.2) },
        { label: t('缩小'), hint: 'Ctrl+滚轮', action: () => canvasRef.current?.zoomBy(1 / 1.2) },
        { label: t('适应窗口'), hint: 'Shift+F', action: () => canvasRef.current?.fitToWindow() },
        { label: t('重置缩放'), action: () => canvasRef.current?.resetZoom() },
        { label: '---', disabled: true, action: () => {} },
        { label: t('复制到沙盒'), action: () => { void handleCopyToSandbox(); } },
      { label: t('导出 SVG'), id: 'export-svg', action: () => doExportSvg() },
      { label: t('导出电路 JSON'), id: 'export-json', action: () => doExportJson() },
      { label: t('导出综合网表'), id: 'export-netlist', action: () => doExportNetlist() },
      ],
    });
  }, [hasCircuit, handleCopyToSandbox, doExportSvg, doExportJson, doExportNetlist]);

  // 右键在画布上是**平移**手势（Canvas 的 handleMouseDown），菜单不能在按下瞬间弹——
  // 按「按下 → 抬起，且中途没移动（>10px 视为拖拽平移）」判定成一次真正的右键点击再弹。
  useEffect(() => {
    const el = canvasContainerRef.current;
    if (!el) return;
    let press: { x: number; y: number; moved: boolean } | null = null;
    const onDown = (e: MouseEvent) => { if (e.button === 2) press = { x: e.clientX, y: e.clientY, moved: false }; };
    const onMove = (e: MouseEvent) => {
      if (!press) return;
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) press.moved = true;
    };
    const onUp = (e: MouseEvent) => {
      if (e.button !== 2 || !press) return;
      const moved = press.moved;
      press = null;
      if (!moved) openCanvasMenuAt(e.clientX, e.clientY);
    };
    // 捕获阶段：joint 的 paper 会在自己的处理里吞掉冒泡阶段的鼠标事件
    el.addEventListener('mousedown', onDown, true);
    el.addEventListener('mousemove', onMove, true);
    el.addEventListener('mouseup', onUp, true);
    return () => {
      el.removeEventListener('mousedown', onDown, true);
      el.removeEventListener('mousemove', onMove, true);
      el.removeEventListener('mouseup', onUp, true);
    };
  }, [openCanvasMenuAt]);

  const closeContextMenu = useCallback(() => setContextMenu(null), []);

  return (
    <div role={embedded ? 'region' : 'main'} aria-label={t(embedded ? '电路画布工作区' : '电路画布')} style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%', overflowY: 'auto', overflowX: 'hidden' }}>
      <h1 className="vv-sr-only">{t('电路画布')}</h1>
    <div
      ref={canvasContainerRef}
      style={{ position: 'relative', width: '100%', flex: '1 0 auto', minHeight: 120, overflow: 'hidden' }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <HomeLink onWidth={onHomeWidth} />
      {/* 画布本体 / 空态 */}
      <div style={{ position: 'absolute', inset: 0 }}>
        {hasCircuit ? (
          <Canvas
            ref={canvasRef}
            circuitJson={(viewJson ?? circuitJson) as Record<string, unknown>}
            theme={theme}
            onError={handleCanvasError}
            locked={false}
            paused={simPaused}
            speedMs={speedMs}
            onRunningChange={handleCanvasRunningChange}
            onSourceJump={handleSourceJump}
            onReady={handleCanvasReady}
            onTick={(t) => setDebugTick(t)}
            onPreviewSubcircuit={(cj, nm) => setPreviewSub({ circuit: cj, name: nm })}
          />
        ) : (
          <div className="flex flex-col justify-center items-center h-full gap-5 select-none overflow-hidden"
            style={{ color: 'var(--text-secondary)', background: 'var(--canvas-bg)' }}>
            <div style={{ opacity: 0.15, display: 'flex' }}>
              {compiling
                ? <Cpu aria-hidden="true" size={48} strokeWidth={1} style={{ color: 'var(--text)' }} />
                : errorCount
                  ? <TriangleAlert aria-hidden="true" size={48} strokeWidth={1} style={{ color: 'var(--text)' }} />
                  : <Files aria-hidden="true" size={48} strokeWidth={1} style={{ color: 'var(--text)' }} />}
            </div>
            <div className="text-base font-medium" role="status" aria-live="polite" style={{ color: 'var(--text)' }}>
              {compiling ? t('正在编译…（暂显上一份电路）') : isDesktopShell() && errorCount ? t('编译失败') : t('还没有电路')}
            </div>
            {!compiling && (
              <div className="text-sm max-w-[420px] text-center leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {isDesktopShell()
                  ? errorCount
                    ? t('查看下方诊断，修改源码或绑定后重新编译。')
                    : t('选择一份 Verilog 源码开始编译。')
                  : t('在 .v 编辑器标题栏点『编译并查看电路』（Ctrl+F5），电路会显示在这里。')}
              </div>
            )}
            {onOpenSourcePicker && !selfSrc && !compiling && !errorCount && (
              <button type="button" data-testid="canvas-open-source" onClick={onOpenSourcePicker}
                className="px-3 py-2 rounded border cursor-pointer flex items-center gap-2"
                style={{ borderColor: 'var(--ide-accent, #0e639c)', background: 'var(--ide-accent, #0e639c)', color: '#fff' }}>
                <span className="codicon codicon-files" aria-hidden="true" />{t('转到文件')}
              </button>
            )}
            {selfSrc && (
              <button type="button" data-testid="source-recompile" aria-disabled={compiling || undefined}
                onClick={() => { if (!compiling) void runSelfCompile(); }}
                className="px-3 py-2 rounded border cursor-pointer disabled:opacity-50"
                style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--text)', opacity: compiling ? 0.5 : 1, cursor: compiling ? 'default' : 'pointer' }}>
                {t('重新编译')}
              </button>
            )}
          </div>
        )}
      </div>

      {/* 工具条（浮在画布上方一行；无电路时不渲染） */}
      {hasCircuit && (
        <CanvasToolbar
          active={paneActive !== false}
          simPaused={simPaused}
          speedMs={speedMs}
          debugTick={debugTick}
          onTogglePause={() => setSimPaused((p) => !p)}
          onStepOnce={() => canvasRef.current?.stepOnce()}
          onSpeedChange={setSpeedMs}
          waveOpen={waveOpen}
          inputsOpen={inputsOpen}
          onToggleWave={() => setWaveOpen((v) => !v)}
          onToggleInputs={() => setInputsOpen((v) => !v)}
          onCopyToSandbox={handleCopyToSandbox}
          onRecompile={selfSrc ? runSelfCompile : undefined}
          sourceName={selfSrc ?? undefined}
          onExportSvg={doExportSvg}
          onExportJson={doExportJson}
          onExportNetlist={doExportNetlist}
          reserveRight={selfSrc ? snapReserve : 0}
          reserveLeft={!embedded && homeLinkVisible() ? homeReserve : 0}
        />
      )}

      {/* 子模块面包屑（App.tsx L1427-1460 形状；工具条占了一行，往下挪）—— 仅钻入时 */}
      {hasCircuit && viewPath.length > 0 && (
        <div
          className="absolute left-2 z-20 flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[var(--fs-md)] select-none"
          style={{ top: 56, maxWidth: 'calc(100% - 64px)', minWidth: 0, overflow: 'hidden', background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}
        >
          <button type="button"
            onClick={() => setViewPath([])}
            className="border-0 cursor-pointer rounded hover:opacity-80"
            style={{ background: 'transparent', color: 'var(--accent)', width: 24, height: 24, display: 'grid', placeItems: 'center', padding: 0, flex: 'none' }}
            title={t('返回顶层模块')}
            aria-label={t('返回顶层模块')}
          ><ArrowLeft aria-hidden="true" size={14} /></button>
          <button type="button"
            onClick={() => setViewPath([])}
            className="border-0 cursor-pointer rounded hover:opacity-80"
            title={(circuitJson as any)?.name || entryBase}
            style={{ background: 'transparent', color: 'var(--text)', fontSize: 'var(--fs-md)', fontWeight: 600, minHeight: 24, minWidth: 0, flex: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '0 4px' }}
          >
            {(circuitJson as any)?.name || entryBase}
          </button>
          {viewPath.map((seg, i) => (
            <span key={i} className="flex items-center gap-1" style={{ minWidth: 0 }}>
              <span style={{ color: 'var(--text-muted)', flex: 'none' }}>›</span>
              <button type="button"
                onClick={() => setViewPath(viewPath.slice(0, i + 1))}
                className="border-0 cursor-pointer rounded hover:opacity-80"
                title={seg}
                style={{
                  background: 'transparent', fontSize: 'var(--fs-md)', minHeight: 24, minWidth: 0, flex: '0 1 auto',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '0 4px',
                  fontWeight: i === viewPath.length - 1 ? 600 : 400,
                  color: i === viewPath.length - 1 ? 'var(--text)' : 'var(--accent)',
                }}
              >{seg}</button>
            </span>
          ))}
        </div>
      )}

      {/* 输入面板浮层（App.tsx L1421-1425 形状：画布右侧） */}
      {inputsOpen && hasCircuit && (
        <div className="absolute top-12 right-2 bottom-2 z-30 flex" style={{ pointerEvents: 'auto' }}>
          <InputPanel canvasRef={canvasRef} open={inputsOpen} onClose={() => setInputsOpen(false)} />
        </div>
      )}

      {/* 波形面板（App.tsx L1601-1609：通道/采样从 Canvas handle 现取） */}
      {waveOpen && hasCircuit && (
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 40 }}>
          <WaveformPanel
            getChannels={waveGetChannels}
            getSample={waveGetSample}
            resetKey={String(waveEpoch)}
            running={!simPaused}
            onClose={() => setWaveOpen(false)}
          />
        </div>
      )}

      {/* AI 对话入口（最小闭环）：画布右上的浮动按钮 + 右侧面板。
          R344（用户硬尺②）：这颗脸**只长在桌面壳**——`isDesktopShell()` 认 `window.__TAURI__`，
          VS Code 扩展的 webview 里永不渲染（扩展禁止自带 AI 交流框，走外部 MCP）；
          桌面壳要自己的 AI 交互面（按 TAURI_PORT_PLAN 挂）。
          R466（用户验收①）：**壳内面板再摘一层**（embedded）——工作台里 AI 走壳 AI 面板
          （活动栏/「查看」菜单/命令面板三路），画布格上不再漂浮球；独立画布页照旧。 */}
      {isDesktopShell() && !embedded && !chatOpen && (
        <button type="button"
          onClick={() => setChatOpen(true)}
          data-testid="agent-entry"   // 活闸按这颗认元素（R200 束11：原来 `r164` 的 marker 写的是 `button[title="AI 助手"]`，束10 改文案时整条臂炸在 boot 的 30 s 超时上＝锚点⛔ 吃上屏文案）
          title={t('助手')}   // R200／#115：⛔ 再叫"AI 助手"——这颗按钮打开的面板里念的是真后端名（`status.agent`）
          style={{
            position: 'absolute', top: 60, right: 8, zIndex: 46,
            width: 36, height: 36, borderRadius: '50%', cursor: 'pointer',
            background: 'var(--vscode-button-background, #0e639c)',
            color: 'var(--vscode-button-foreground, #fff)', border: 'none', fontSize: 13, fontWeight: 700,
          }}
        >AI</button>
      )}
      {isDesktopShell() && !embedded && chatOpen && <ChatPanel onClose={() => setChatOpen(false)} />}

      {/* ：这颗画布的「上一版」（右上第一行，坐标与 .djs 页同一颗 `SnapshotEntry`）。
          ⛔ 在没有 ?src= 的那一扇挂：VS Code 壳里那份 .v 由编辑器自己管，画布连根相对名都拿不到——
          指过去就是让用户找一颗不存在的东西（那句"桌面壳⛔ 那颗按钮"的同一条纪律反过来用）。 */}
      {selfSrc && <SnapshotEntry docName={selfSrc} dock={snap} onWidth={onSnapWidth} />}

      {/*  前半：画布右上的「设置」入口（只读那块）。入口与面板收成一颗 `SettingsDock`——
          文档画布（`doc.html`）挂同一颗，⛔ 两处各写一遍坐标与文案（#153 那一族的漂移面）。
          R466（用户验收⑥）：壳内面板摘除（embedded）——设置走顶部菜单（文件▸设置）与活动栏
          齿轮菜单；独立画布页照旧（活闸 boot marker settings-entry 仍有着落）。 */}
      {!embedded && <SettingsDock top={104} />}

      {/* R40 子部件「快捷查看展开图」：只读预览，可逐层钻取（App.tsx L1613-1620 形状） */}
      {previewSub && (
        <SandboxExpandModal
          cell={null}
          initialCircuit={previewSub.circuit}
          initialName={previewSub.name}
          theme={theme}
          onClose={() => setPreviewSub(null)}
        />
      )}

      {/* 轻量提示条（引擎被坏线停了 / 复制落盘反馈）；G15（R523）：transient 臂＝
          useTransientNote 的注行；导出成功那条 sticky＋「打开所在目录」已迁壳级 noticeService
          （右上角栈，点击即关）——两臂分家后 flash 换条⛔ 再互吞 sticky 条的按钮。 */}
      {/*  同族（正本见 `SandboxCanvas.tsx` 的 `data-sb-doc-empty-guide`）：`left:'50%'`＋
          `translateX(-50%)` 让 shrink-to-fit 只按「父宽的一半」算可用宽 ⇒ 窄格里横幅一字一行、
          `maxWidth:'70%'` 那帽吃不到。改 left/right 归零＋`width:'fit-content'`＋`margin:'0 auto'`。 */}
      {noticeLine !== null && (
        <div data-canvas-notice role="status" aria-live="polite" style={{
          position: 'absolute', top: 'var(--vv-canvas-notice-top, 8px)', left: 0, right: 0, width: 'fit-content', margin: '0 auto', zIndex: 25,
          maxWidth: 'min(70%, calc(100% - 96px))', padding: '6px 12px', borderRadius: 6,
          // R597／#36：480＋画布宿主 130 高现场——本条长到 89px 与底锚 legacy 条（152px）
          // 竖叠 89px（R595 C 幕字据）。两臂各吃宿主 38% 帽＋内滚＝顶底各占其位⛔ 互叠；
          // 高档（1920：本条 27・legacy 45）远在帽内＝逐字零回归。
          maxHeight: '38%', overflowY: 'auto',
          background: 'var(--vscode-editorWarning-background, rgba(217,119,6,0.95))',
          /* R497 I-1（wb41）：横幅字色改吃成对令牌——旧 editorWarning-foreground 配横幅底
           * light 同色 1.00:1 字不可见。 */
          color: 'var(--vv-fg-on-warning-banner, #1f1f1f)', fontSize: 'var(--fs-xs)',
          boxShadow: '0 6px 18px var(--vscode-widget-shadow, rgba(0,0,0,.28))',
        }}>
          <span>{noticeLine}</span>
        </div>
      )}

      {/* B1：旧版 localStorage 档的一次性迁移条（不迁完一直挂着，⛔ 自动消失） */}
      {legacyItems.length > 0 && (
        <div data-legacy-bar style={{
          position: 'absolute', bottom: 12, left: 0, right: 0, width: 'fit-content', margin: '0 auto', zIndex: 30,
          display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', borderRadius: 8, maxWidth: 'calc(100% - 24px)',
          // R597／#36：fit-content 条被宿主挤扁时单行硬排＝「不再提示」右缘 547 出宿主 480
          //（C2 幕字据）＋文案压成 min-content 竖排。wrap＝文案一行、钮一行，钮永远在场。
          flexWrap: 'wrap',
          // R597／#36：同款帽（见 data-canvas-notice 注）——修前 480 档本条长 152 顶出宿主上缘 34px。
          maxHeight: '38%', overflowY: 'auto',
          background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)',
          fontSize: 'var(--fs-sm)', boxShadow: '0 6px 18px var(--vscode-widget-shadow, rgba(0,0,0,.28))',
        }}>
          <span>{t('检测到 {count} 个旧版本地文件（存于浏览器 localStorage）。迁移后它们会成为工作区里的真文件（.v / .djs）。', { count: legacyItems.length })}</span>
          <button type="button" onClick={handleMigrateLegacy} style={{
            minHeight: 24, padding: '4px 12px', border: 'none', borderRadius: 6, cursor: 'pointer', flexShrink: 0,
            background: 'var(--vscode-button-background, var(--accent))',
            color: 'var(--vscode-button-foreground, #fff)', fontWeight: 600, fontSize: 'var(--fs-sm)',
          }}>{t('迁移到工作区')}</button>
          <button type="button" onClick={() => { dismissLegacyMigration(); setLegacyItems([]); }} style={{
            minHeight: 24, padding: '4px 10px', border: '1px solid var(--border)', borderRadius: 6, cursor: 'pointer', flexShrink: 0,
            background: 'var(--vscode-button-secondaryBackground, transparent)',
            color: 'var(--vscode-button-secondaryForeground, var(--text-secondary))', fontSize: 'var(--fs-sm)',
          }}>{t('不再提示')}</button>
        </div>
      )}

      {/* 画布右键菜单（旧 App.tsx 同款：点外/Esc 关闭，ContextMenu 组件自带） */}
      {contextMenu && (
        <ContextMenu x={contextMenu.x} y={contextMenu.y} items={contextMenu.items} onClose={closeContextMenu} />
      )}

      {partSearchOpen && (
        <PartSearchDialog open onClose={() => setPartSearchOpen(false)} getSource={() => partSearchRegistry.get()} />
      )}
    </div>
    {/* R392：诊断区⛔ flexShrink 0——窄面板下 230px 硬顶把画布容器挤到 42px、重编钮溢出压诊断区（r164[16] 实测）；内容区本有 32vh 内滚＝收缩安全。 */}
    {isDesktopShell() && yosysLog && (
      <details data-compile-diagnostics open={diagnosticsOpen}
        onToggle={(event) => setDiagnosticsOpen(event.currentTarget.open)}
        style={{ marginBottom: 36, background: 'var(--panel-bg)', color: 'var(--text)', borderTop: '1px solid var(--border)', fontSize: 'var(--fs-sm)' }}>
        <summary className="px-3 py-2 cursor-pointer" style={{ overflowWrap: 'anywhere' }}>
          <span className="font-semibold">{t('编译诊断')}</span>
          {' · '}
          <span role="status">{compiling ? t('正在编译…') : t('错误 {errors} · 警告 {warnings}', { errors: errorCount, warnings: problems.length - errorCount })}</span>
          {compiling && (
            // 编译 worker 化：真取消钮（terminate 在飞的 worker——点了就真停，没有半份产物；
            //  ⛔ 装「已停止」的放弃等待——那是没有取消通道时代的词）。
            <button type="button" data-workbench-compile-abandon title={t('取消编译（立即停止，没有半份产物）')}
              aria-label={t('取消编译')} onClick={(e) => { e.preventDefault(); e.stopPropagation(); cancelCompile(); }}
              style={{ marginLeft: 8, minHeight: 24, cursor: 'pointer', background: 'none', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--text)', fontSize: 'var(--fs-sm)', padding: '0 6px' }}>
              {t('取消')}
            </button>
          )}
          {restored && (
            <span className="block pl-4" style={{ color: 'var(--text-secondary)' }}>{t('上次编译留档')}</span>
          )}
          {problems[0] && (
            <span className="block truncate pl-4" style={{ color: 'var(--text-secondary)' }}>
              {problems[0].fileName}{problems[0].line === null ? '' : `:${problems[0].line}`} — {problems[0].message}
            </span>
          )}
        </summary>
        <div className="px-3 pb-3" style={{ maxHeight: '32vh', overflow: 'auto' }}>
          {problems.length > 0 ? (
            <ol className="m-0 p-0 list-none">
              {problems.map((problem, index) => (
                <li key={index} data-compile-problem className="py-2" style={{ borderTop: '1px solid var(--border)', overflowWrap: 'anywhere' }}>
                  <span style={{ color: problem.severity === 'error' ? 'var(--danger)' : 'var(--warning)' }}>
                    {problem.severity === 'error' ? t('错误') : t('警告')}
                  </span>{' '}
                  <code>{problem.fileName}{problem.line === null ? '' : `:${problem.line}`}</code>
                  <div style={{ whiteSpace: 'pre-wrap', userSelect: 'text' }}>{problem.message}</div>
                </li>
              ))}
            </ol>
          ) : !compiling && <p style={{ color: 'var(--text-secondary)' }}>{t('没有编译问题。')}</p>}
          <details data-compile-log>
            <summary className="py-2 cursor-pointer">{t('编译日志')}</summary>
            <pre className="m-0" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', userSelect: 'text' }}>{yosysLog}</pre>
          </details>
        </div>
      </details>
    )}
    </div>
  );
}
