import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { t } from '../i18n';
import { DockviewReact, DockviewApi, DockviewReadyEvent, IDockviewPanelProps } from 'dockview-react';
import 'dockview-react/dist/styles/dockview.css';
import { Tree, type NodeApi } from 'react-arborist';
import { DndProvider } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import { bridgeListDocs, bridgeListSources, bridgeReadSource, bridgeOpenDoc, bridgeStatus, isDesktopShell, setSrcOverride, type DocsList, type ShellStatus, type SourcesList } from '../lib/host/desktop';
import { getVsCodeApiOrNull } from '../lib/host/vscodeHost';
import CanvasApp from '../canvas/CanvasApp';
import DocApp from '../doc/DocApp';
import { requestIdeOpen, onIdeOpen } from './ideBus';
// R368：侧栏层级树合成器（平铺 relpath → 文件夹/叶子树；叶子 id 契约见 explorerTree.ts 注）。
import { buildExplorerTree, type ExplorerNode } from './explorerTree';
import TitleBar from './TitleBar';
import Home from './Home';

/**
 * R362／#202：桌面壳 IDE 框架主人（推翻重做刀）——app.html 直启这一颗，双态路由死。
 * 六区照 VS Code（Dark Modern 为正本・Light Modern 可切）：
 *   标题栏 35px（TitleBar・decorations off 自绘）＋活动栏 48px（真功能钮：资源管理器/AI 面板/主题）
 *   ＋侧边栏 300px 可拖 170–480（源码/文档两节・react-arborist 真数据树）＋dockview 编辑区
 *   （首格＝欢迎 tab〔Home〕・源码只读格）＋AI 辅助栏（诚实占位）＋状态栏 22px（工程目录・真颗数）。
 * ⚠ 主题档位主人在这里（localStorage 'vvh.ide.theme'＋documentElement.dataset.ideTheme）；
 *   app.html 头部那颗先行脚本在 React 装载前把同一档位提前挂上（⛔ 白闪）。
 * ⚠ 图标＝@vscode/codicons（VS Code 同款字体）——本文件 ⛔ lucide。
 * R367／#202：画布/文档格也进编辑区（dockview 单实例面板：CanvasApp/DocApp 整颗进壳）——
 *   打开走 ideBus 事件总线（requestIdeOpen/onIdeOpen，src/app ⛔ location.href 整页跳拆壳）；
 *   画布编译目标经 setSrcOverride 渲染期覆盖（⛔ URL 参数）；主题类（vscode-dark/light）
 *   documentElement＋body 双挂（垫片按 OS 先挂的类在这里被纠正）。
 * R368／#202：侧栏平铺假树→真层级树（explorerTree.ts 前端合成——宿主清单桥仍交平铺 relpath，
 *   ⛔ 新增宿主 RPC）：文件夹行＝chevron＋folder 图标（点行开合走 onActivate 的 dir: 分流）；
 *   节头计数＝真 total（帽前颗数），truncated 时节尾诚实注（Home 同款措辞键，⛔ 新造第二句）。
 */
/** 宿主那句带 `[API_*]` 的失败串原样上屏（裁长度：侧栏⛔ 把布局撑破）。 */
const why = (e: unknown) => String((e as Error)?.message || e).slice(0, 160);
/** 侧栏宽度夹紧域（VS Code 同族：min 170＝sidebarPart.ts:48 minimumWidth；拖太宽编辑区没地方住→480 自有帽）。 */
const SIDE_MIN = 170, SIDE_MAX = 480;
/** 侧栏宽度记忆键（UI 临时态走 localStorage——与 last-project.json〔工程态〕分档）。 */
const SIDE_WIDTH_KEY = 'vvh.wb.sideWidth';
/** 夹宽（读档与拖拽共用一颗主人——散出去＝两处各夹一遍迟早漂）。 */
const clampSide = (w: number) => Math.min(SIDE_MAX, Math.max(SIDE_MIN, w));
/** 主题档位记忆键（与 IdeShell 的 toggle 共用；app.html 先行脚本读同一颗）。 */
const THEME_KEY = 'vvh.ide.theme';
/** 空清单包（非桌面壳/桥失败两处的落底值——total 0・无帽话；真失败脸由 sideErr 说）。R368 起
 *  侧栏存整包（SourcesList/DocsList——节头计数要 total、节尾诚实注要 truncated），⛔ 再压成 string[]。 */
const EMPTY_SOURCES: SourcesList = { sources: [], total: 0, truncated: false };
const EMPTY_DOCS: DocsList = { docs: [], total: 0, truncated: false };

/** 量一颗元素的真实尺寸（react-arborist 虚拟化树要显式 width/height）；relayoutKey 变化时重挂观察。 */
function useElementSize<T extends HTMLElement>(relayoutKey?: boolean) {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<[number, number]>([220, 300]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize([el.clientWidth, el.clientHeight]));
    ro.observe(el);
    return () => ro.disconnect();
  }, [relayoutKey]);
  return { ref, size };
}

/** R364：Monaco（VS Code 编辑器本体）单次装载主人——源码格开了才载（动态 import＝欢迎页首屏
 *  零增量）；语言注册走 monaco 0.57 的 definitions 路径（.v→verilog／.sv→systemverilog 双 id
 *  同源 tokenizer）；editor worker 一次配齐（无 worker＝unicode 高亮那族功能暗病）；
 *  双主题对表 VS Code Dark+／Light+ 只定义一次。 */
type MonacoNs = typeof import('monaco-editor/editor/editor.api.js');
type MonacoEditorInstance = import('monaco-editor/editor/editor.api.js').editor.IStandaloneCodeEditor;
let monacoOnce: Promise<MonacoNs> | null = null;
const loadMonaco = (): Promise<MonacoNs> => (monacoOnce ??= (async () => {
  const { default: EditorWorker } = await import('monaco-editor/editor/editor.worker.js?worker');
  // ⚠ MonacoEnvironment 只是类型层的 declare global（运行时这名字还不存在）——裸引用＝ReferenceError，走 globalThis。
  if (!globalThis.MonacoEnvironment) globalThis.MonacoEnvironment = { getWorker: () => new EditorWorker() };
  const monaco = await import('monaco-editor/editor/editor.api.js');
  await import('monaco-editor/languages/definitions/systemverilog/register.js');
  monaco.editor.defineTheme('vv-dark', {
    base: 'vs-dark', inherit: true,
    rules: [
      { token: 'comment', foreground: '6A9955' },
      { token: 'keyword', foreground: '569CD6' },
      { token: 'number', foreground: 'B5CEA8' },
      { token: 'string', foreground: 'CE9178' },
    ],
    colors: {
      'editor.background': '#1f1f1f',
      'editor.foreground': '#cccccc',
      'editorLineNumber.foreground': '#6e7681',
      'editorLineNumber.activeForeground': '#cccccc',
      'editor.selectionBackground': '#264f78',
    },
  });
  monaco.editor.defineTheme('vv-light', {
    base: 'vs', inherit: true,
    rules: [
      { token: 'comment', foreground: '008000' },
      { token: 'keyword', foreground: '0000FF' },
      { token: 'number', foreground: '098658' },
      { token: 'string', foreground: 'A31515' },
    ],
    colors: {
      'editor.background': '#ffffff',
      'editor.foreground': '#3b3b3b',
      'editorLineNumber.foreground': '#6e7681',
      'editorLineNumber.activeForeground': '#3b3b3b',
      'editor.selectionBackground': '#add6ff',
    },
  });
  return monaco;
})());

/** 源码只读格：点侧栏的源码节点开的 tab——R364 起＝Monaco 编辑器（VS Code 编辑器本体：
 *  行号／Verilog 真语法高亮／minimap／搜索全由真件出；本文件 ⛔ 手搓词表切词）。 */
function SourcePanel(props: IDockviewPanelProps) {
  const [body, setBody] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const path = (props.params as { path?: string } | undefined)?.path ?? '';
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<MonacoEditorInstance | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    setBody(null); setErr(null);
    bridgeReadSource(path)
      .then((r) => { if (live) setBody(r.content); })
      .catch((e) => { if (live) setErr(why(e)); });
    return () => { live = false; };
  }, [path]);
  // 编辑器挂载：正文到手才建（Monaco 动态载入）；卸载即销毁（⛔ 编辑器挂后台）。
  useEffect(() => {
    if (body === null) return;
    let live = true;
    let ed: MonacoEditorInstance | null = null;
    void loadMonaco().then((monaco) => {
      const host = hostRef.current;
      if (!live || !host) return;
      ed = monaco.editor.create(host, {
        value: body,
        language: /\.(sv|svh)$/i.test(path) ? 'systemverilog' : 'verilog',
        theme: document.documentElement.dataset.ideTheme === 'light' ? 'vv-light' : 'vv-dark',
        readOnly: true,
        automaticLayout: true,
        fontFamily: "'Consolas', 'Cascadia Mono', 'JetBrains Mono', monospace",
        fontSize: 14,
        lineHeight: 19,
      });
      editorRef.current = ed;
    });
    return () => { live = false; ed?.dispose(); editorRef.current = null; };
  }, [body, path]);
  // 主题档位跟随：IdeShell 切 dataset，这里盯住属性变化跟着切 Monaco 主题（双主题同源）。
  useEffect(() => {
    const obs = new MutationObserver(() => {
      if (!editorRef.current) return;
      void loadMonaco().then((m) => m.editor.setTheme(document.documentElement.dataset.ideTheme === 'light' ? 'vv-light' : 'vv-dark'));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ide-theme'] });
    return () => obs.disconnect();
  }, []);
  return (
    <div className="vv-source-pane">
      {/* R367／#202：工具条——「编译并查看电路」把这份源码送上壳内画布格（ideBus 事件，
          单 current 主人开格；⛔ location.href 整页跳拆壳）。Monaco 挂载点不动（hostRef 仍指 .vv-source）。 */}
      <div className="vv-source-head">
        <button className="vv-source-act" onClick={() => requestIdeOpen({ kind: 'canvas', src: path, name: path })}>
          <span className="codicon codicon-circuit-board" />{t('编译并查看电路')}
        </button>
      </div>
      <div className="vv-source" data-workbench-source ref={hostRef}>
        {err
          ? <p className="d" data-workbench-source-error>{t('源码没能读出来：')}{err}</p>
          : body === null
            ? <p className="d">{t('读取中…')}</p>
            : null}
      </div>
    </div>
  );
}

/** 欢迎格：Home 整颗复用（hero「打开工程文件夹…」等全在——欢迎页的锚一颗不少）。 */
function WelcomePanel() {
  return <div className="vv-welcome"><Home /></div>;
}

/** 画布格（R367／#202）：CanvasApp 整颗进壳。⚠ 渲染体内**同步** setSrcOverride——嵌进面板的窗
 *  改不了自己的 location.search，编译目标由宿主塞内存覆盖值交（srcParam() 有覆盖直回）；父渲染体
 *  先于子 effect ⇒ 覆盖必须发生在渲染期（⛔ 塞 effect＝晚一拍，CanvasApp 首帧拿到旧 src）。
 *  key={src ?? ''}：换源＝旧画布整颗卸掉重挂→CanvasApp 自动重编译新 src；''＝空白画布。 */
function CanvasPanel(props: IDockviewPanelProps) {
  const src = (props.params as { src?: string | null } | undefined)?.src ?? null;
  setSrcOverride(src);
  return (
    <div className="ide-panel-host" data-workbench-panel-canvas>
      <CanvasApp key={src ?? ''} />
    </div>
  );
}

/** 文档格（R367／#202）：DocApp 整颗进壳，装载走宿主原通道——effect [path] 调 bridgeOpenDoc
 *  （仅桌面壳：getVsCodeApiOrNull 在场才调），失败落错误句脸（why 原句上屏，⛔ 静默白格）。
 *  ⚠ 子（DocApp）effect 先于父（DocPanel）effect 挂监听 ⇒ 宿主推回的 init 信封接得住；
 *  StrictMode 双挂下重复调 bridgeOpenDoc 无害（宿主幂等）。 */
function DocPanel(props: IDockviewPanelProps) {
  const [err, setErr] = useState<string | null>(null);
  const path = (props.params as { path?: string } | undefined)?.path ?? '';
  useEffect(() => {
    if (!path || !getVsCodeApiOrNull()) return;
    let live = true;
    setErr(null);
    bridgeOpenDoc(path).catch((e) => { if (live) setErr(why(e)); });
    return () => { live = false; };
  }, [path]);
  return (
    <div className="ide-panel-host" data-workbench-panel-doc>
      {err && <p className="d" data-workbench-panel-doc-error>{t('文档没能打开：')}{err}</p>}
      <DocApp />
    </div>
  );
}

const components = { welcome: WelcomePanel, source: SourcePanel, canvas: CanvasPanel, doc: DocPanel };

export default function IdeShell() {
  const [api, setApi] = useState<DockviewApi | null>(null);
  // R368：侧栏存整包（total/truncated 保留——节头真 total 计数与节尾诚实注的数据源；⛔ 压成 string[]）。
  const [sources, setSources] = useState<SourcesList | null>(null);
  const [docs, setDocs] = useState<DocsList | null>(null);
  const [status, setStatus] = useState<ShellStatus | null>(null);
  const [sideErr, setSideErr] = useState<string | null>(null);
  // 侧栏显隐（活动栏「资源管理器」那颗点开/收起——VS Code 点同一颗图标折叠侧栏）。
  const [sideOpen, setSideOpen] = useState(true);
  // 侧栏宽度可拖（夹紧 170–480）＋localStorage 记住（UI 临时态）；默认 300＝VS Code 持久化缺省（layout.ts:2879）。
  const [sideWidth, setSideWidth] = useState(300);
  // AI 辅助栏（右侧）：诚实占位可开合（活动栏「AI 面板」那颗／「查看」菜单同一颗 toggle）。
  const [auxOpen, setAuxOpen] = useState(true);
  // R362：主题档位（'dark'＝缺省正本；读档失败＝dark——⛔ 拿异常炸框架）。
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; }
  });
  // R367／#202：主题类双挂——'dark'/'light' 两档都把 'vscode-dark'/'vscode-light' 挂上
  // documentElement 与 body 两处（dockview 面板／子件 useVscodeTheme 认 body 的类；app.html
  // 垫片先按 OS 挂的那份要在这里被纠正成档位真值）。effect [theme] 挂载也跑＝垫片的类马上被纠。
  // 同一 effect 顺带置 body[data-ide-shell]='1' 壳标记（HomeLink／样式认壳），卸载清标记。
  useEffect(() => {
    const on = theme === 'light' ? 'vscode-light' : 'vscode-dark';
    const off = theme === 'light' ? 'vscode-dark' : 'vscode-light';
    if (theme === 'light') document.documentElement.dataset.ideTheme = 'light';
    else delete document.documentElement.dataset.ideTheme;
    document.documentElement.classList.remove(off);
    document.documentElement.classList.add(on);
    document.body.classList.remove(off);
    document.body.classList.add(on);
    document.body.dataset.ideShell = '1';
    return () => { delete document.body.dataset.ideShell; };
  }, [theme]);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => { // 读档：记过的宽度回放（隐私模式读不进＝用默认宽，⛔ 抛出炸工作台）。
    try {
      const v = Number(localStorage.getItem(SIDE_WIDTH_KEY));
      if (Number.isFinite(v) && v > 0) setSideWidth(clampSide(v));
    } catch { /* localStorage 不可用＝默认宽 */ }
  }, []);
  useEffect(() => { rootRef.current?.style.setProperty('--ide-side', `${Math.round(sideWidth)}px`); }, [sideWidth]);
  // 拖宽（pointer capture——拖出侧栏外也跟手；实时夹紧）。
  const dragging = useRef(false);
  const onResizeDown = (e: RPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragging.current = true;
  };
  const onResizeMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    setSideWidth(clampSide(e.clientX - 48)); // 48＝活动栏宽（拖拽起点基准）。
  };
  const onResizeUp = () => {
    if (!dragging.current) return;
    dragging.current = false;
    setSideWidth((w) => { // 落盘最新值（回调版拿拖完的真值，⛔ 拿渲染快照）。
      try { localStorage.setItem(SIDE_WIDTH_KEY, String(Math.round(w))); } catch { /* 写不进＝内存里还留着 */ }
      return w;
    });
  };
  // 源码/文档两节可折叠（VS Code 侧栏 section 形——节头点击折叠/展开）。
  const [secOpen, setSecOpen] = useState({ src: true, doc: true });
  const allOpen = secOpen.src && secOpen.doc;
  // R368：树内文件夹缺省全收（openByDefault false＝VS Code explorer 不自动展开目录）。
  // 「全部折叠/展开」要**同时**收放树内文件夹：arborist 的 openByDefault 只在挂载建 internal
  // tree 那一刻读一次，没有事后「全收/全放」的声明式入口——于是 Tree remount（key=treeEpoch 变化
  // ＝整颗重挂）重放缺省开合。remount 抹掉的折叠态正是这颗按钮要抹掉的东西（真数据树此刻没有
  // 值得保的持久折叠态）；TreeApi.openAll/closeAll 那条路要对两节各持 ref 且节收起时 ref 悬空，不如重挂直。
  const [treeOpen, setTreeOpen] = useState(false);
  const [treeEpoch, setTreeEpoch] = useState(0);
  // 主题切换（「查看」菜单与活动栏栏底那颗共用）：切完即落盘——下次开窗不闪。
  const toggleTheme = () => setTheme((v) => {
    const next = v === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(THEME_KEY, next); } catch { /* 写不进＝本窗内仍生效 */ }
    return next;
  });
  // 桥读数的「卸载后⛔ setState」守卫（轮询与刷新钮共用一颗）。
  // ⚠ React 18 StrictMode（main.tsx 包着）开发态把 effect 走一遍模拟卸载再重挂——只挂 cleanup 的
  //   ref 守卫会被那次模拟卸载永久关死（alive.current=false 再没人拨回来，桥读数全部静默丢弃，
  //   侧栏永远「读取中…」）；effect 体里先复位＝重挂后守卫重新武装，真卸载照旧关死。
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  /** 清单刷新的主人（轮询到位后与头部「刷新」钮共用——⛔ 两处各拉一遍）。 */
  const reload = () => {
    if (!getVsCodeApiOrNull()) return;
    setSideErr(null);
    bridgeListSources().then((r: SourcesList) => { if (alive.current) setSources(r); })
      .catch((e) => { if (alive.current) { setSources(EMPTY_SOURCES); setSideErr(why(e)); } });
    bridgeListDocs().then((r: DocsList) => { if (alive.current) setDocs(r); })
      .catch((e) => { if (alive.current) { setDocs(EMPTY_DOCS); setSideErr(why(e)); } });
    bridgeStatus().then((s: ShellStatus) => { if (alive.current) setStatus(s); })
      .catch(() => { if (alive.current) setStatus(null); });
  };
  // 桥面读数（与 Home 同款的有界轮询：垫片没亮就等，4 秒后回静态树）。
  useEffect(() => {
    if (!isDesktopShell()) { setSources(EMPTY_SOURCES); setDocs(EMPTY_DOCS); return; }
    const poll = setInterval(() => {
      if (!getVsCodeApiOrNull()) return;
      clearInterval(poll);
      reload();
    }, 120);
    const kill = setTimeout(() => clearInterval(poll), 4000);
    return () => { clearInterval(poll); clearTimeout(kill); };
  }, []);
  const onReady = (e: DockviewReadyEvent) => {
    setApi(e.api);
    e.api.addPanel({ id: 'welcome', component: 'welcome', title: t('欢迎') });
  };
  // R367／#202：单实例面板主人（openCanvas/openDoc/openWelcome）——canvas/doc 的面板 id 恒定
  // （字面量 'canvas'/'doc'，⛔ 变化 id 再开一格＝多 tab 回潮），已开＝retarget（panel.api.updateParameters
  // 换参数＋setTitle 换 tab 名）＋focus，面板⛔ 重开。
  // 单 current：宿主 {vvh:'doc'} 通道是单 current（Rust open_doc_at 只记一颗 current 文档），
  // 多 doc tab 会互相串台——单 current 语义钉死在这里，多 tab＝后续刀。
  const openCanvas = (src: string | null, name?: string) => {
    if (!api) return;
    const existing = api.getPanel('canvas');
    if (existing) {
      existing.api.updateParameters({ src });
      existing.api.setTitle(name ?? t('电路画布'));
      existing.focus();
      return;
    }
    api.addPanel({ id: 'canvas', component: 'canvas', title: name ?? t('电路画布'), params: { src } });
  };
  const openDoc = (path: string, name?: string) => {
    if (!api) return;
    const existing = api.getPanel('doc');
    if (existing) {
      existing.api.updateParameters({ path });
      existing.api.setTitle(name ?? path);
      existing.focus();
      return;
    }
    api.addPanel({ id: 'doc', component: 'doc', title: name ?? path, params: { path } });
  };
  // 回欢迎格（HomeLink 的 requestIdeOpen({kind:'welcome'})）：已有欢迎 tab＝focus，没有＝照 onReady 同款补开。
  const openWelcome = () => {
    if (!api) return;
    const existing = api.getPanel('welcome');
    if (existing) { existing.focus(); return; }
    api.addPanel({ id: 'welcome', component: 'welcome', title: t('欢迎') });
  };
  // R367／#202：ideBus 订阅（effect [api]——api 未挂时订阅也没处开格；发端都住在壳内的格里，
  // dockview ready 早于一切可点面）。卸载退订（onIdeOpen 回执原样交还 cleanup——⛔ 泄漏监听）。
  useEffect(() => {
    if (!api) return;
    return onIdeOpen((d) => {
      if (d.kind === 'canvas') openCanvas(d.src, d.name);
      else if (d.kind === 'doc') openDoc(d.path, d.name);
      else openWelcome();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- effect [api]：open* 是渲染期闭包，api 一变即重订
  }, [api]);
  // 侧栏激活分流：源码→只读格（去重：已开的格聚焦）；文档→壳内文档格（单 current 主人 openDoc——
  // ⛔ 变化 id 多开 tab；打开失败由 DocPanel 的错误句脸说——侧栏⛔ 顶替）。
  // R368：arborist 对文件夹行同样触发 onActivate（其 handleClick 只 select+activate，不自动
  // toggle）——文件夹 id（dir: 前缀）在这里只做展开/收起；叶子分流（src:/doc: 契约）原样。
  const onActivate = (node: NodeApi<ExplorerNode>) => {
    const id = node.id;
    if (id.startsWith('dir:')) { node.toggle(); return; }
    if (id.startsWith('src:')) {
      const path = id.slice(4);
      const existing = api?.getPanel(id);
      if (existing) { existing.focus(); return; }
      api?.addPanel({ id, component: 'source', title: path, params: { path } });
    } else if (id.startsWith('doc:')) {
      openDoc(id.slice(4));
    }
  };
  // R368：两节的体＝buildExplorerTree 合成的层级树（宿主平铺 relpath → 路径段文件夹，见
  // explorerTree.ts）。useMemo 包住——依赖 sources/docs **数组身份**：刷新才重建；无关重渲染
  // （折叠节/切主题/状态栏跳动）拿同一棵树对象，arborist 的折叠态不因 data 换身份被抖掉。
  const srcTree = useMemo<ExplorerNode[] | null>(() => (sources === null ? null : buildExplorerTree(sources.sources, 'src')), [sources]);
  const docTree = useMemo<ExplorerNode[] | null>(() => (docs === null ? null : buildExplorerTree(docs.docs, 'doc')), [docs]);
  const allEmpty = sources !== null && docs !== null && sources.sources.length === 0 && docs.docs.length === 0;
  // 节体容器尺寸（虚拟化树要显式高；折叠再展开时 relayoutKey 变化重挂 ResizeObserver）。
  const srcBox = useElementSize<HTMLDivElement>(secOpen.src);
  const docBox = useElementSize<HTMLDivElement>(secOpen.doc);
  /** 节渲染（源码/文档两节同构——header 折叠钮＋chevron＋计数；body＝arborist 层级树＋节尾诚实注）。 */
  const renderSection = (kind: 'src' | 'doc', treeData: ExplorerNode[] | null, box: { ref: React.Ref<HTMLDivElement>, size: [number, number] }, name: string) => {
    // 整包读数（R368：计数与帽话的数据源——⛔ 压成 string[] 丢 total/truncated）。
    const list = kind === 'src' ? sources : docs;
    const rels = list === null ? [] : 'sources' in list ? list.sources : list.docs;
    return (
      <section className="ide-side-section" data-workbench-section={kind}>
        <button className="ide-sec-head" onClick={() => setSecOpen((v) => ({ src: kind === 'src' ? !v.src : v.src, doc: kind === 'doc' ? !v.doc : v.doc }))}>
          <span className={'ide-chevron' + (secOpen[kind] ? ' ide-chevron-open' : '')}><span className="codicon codicon-chevron-right" /></span>
          <span className="ide-sec-name">{name}</span>
          {/* R368：节头计数＝文件总数（宿主 total——帽前真颗数；列出数≠它时由节尾诚实注说破）。 */}
          <span className="ide-sec-count">{list?.total ?? 0}</span>
        </button>
        {secOpen[kind] && (
          <>
            <div className="ide-sec-body" ref={box.ref}>
              {/* key=treeEpoch：「全部折叠/展开」时整颗重挂重放 openByDefault（为什么 remount
                  见 treeOpen 注）；openByDefault=false＝初始全收（VS Code explorer 不自动展开）。 */}
              <Tree key={treeEpoch} data={treeData ?? []} width={box.size[0]} height={box.size[1]} onActivate={onActivate} rowHeight={22} indent={8} openByDefault={treeOpen}>
                {(p: { node: NodeApi<ExplorerNode>, style: object, dragHandle?: React.Ref<HTMLDivElement> }) => (
                  <div className="ide-node" style={p.style} ref={p.dragHandle}>
                    {/* 叶子行保持现样（codicon-file-code/file）；文件夹行＝chevron（右向・展开转下，
                        复用节头 .ide-chevron 形）＋ codicon-folder——点行开合走 onActivate 的 dir: 分流。 */}
                    {p.node.isLeaf
                      ? <span className={'codicon ' + (kind === 'src' ? 'codicon-file-code' : 'codicon-file')} />
                      : <>
                        <span className={'ide-chevron' + (p.node.isOpen ? ' ide-chevron-open' : '')}><span className="codicon codicon-chevron-right" /></span>
                        <span className="codicon codicon-folder" />
                      </>}
                    <span className="ide-node-name">{p.node.data.name}</span>
                  </div>
                )}
              </Tree>
            </div>
            {/* R368：清单帽咬下去时节尾诚实注（Home 同款措辞键——⛔ 新造第二句）。住量高的 body
                外面（flex none 一行，不进 ResizeObserver 的测量盒——树高不被注撑）。 */}
            {list?.truncated && (
              <p className="ide-sec-truncated" data-workbench-truncated>{t('工程里的文件比这更多——宿主这次只读出前 {n} 份（清单帽）。', { n: rels.length })}</p>
            )}
          </>
        )}
      </section>
    );
  };
  return (
    <div className="ide-shell" data-workbench-root ref={rootRef}>
      <TitleBar sideOpen={sideOpen} auxOpen={auxOpen} onToggleSide={() => setSideOpen((v) => !v)} onToggleAux={() => setAuxOpen((v) => !v)} onToggleTheme={toggleTheme} />
      <div className="ide-body">
        {/* 活动栏（48px・真功能钮）：资源管理器 toggle／AI 面板 toggle／栏底主题切换——⛔ 假装饰图标。 */}
        <nav className="ide-activitybar" data-workbench-activitybar>
          <button className={'ide-ab-btn' + (sideOpen ? ' ide-ab-active' : '')} data-workbench-toggle-sidebar
            title={t('资源管理器')} onClick={() => setSideOpen((v) => !v)}><span className="codicon codicon-files" /></button>
          <button className={'ide-ab-btn' + (auxOpen ? ' ide-ab-active' : '')} data-workbench-toggle-aux
            title={t('AI 面板')} onClick={() => setAuxOpen((v) => !v)}><span className="codicon codicon-hubot" /></button>
          <div className="ide-ab-spacer" />
          <button className="ide-ab-btn" data-ide-toggle-theme title={t('切换主题')} onClick={toggleTheme}>
            <span className="codicon codicon-color-mode" />
          </button>
        </nav>
        {sideOpen && (
          <aside className="ide-sidebar" data-workbench-sidebar>
            {/* 头部动作区（VS Code 视图头形）——刷新清单/折叠全部，都是真功能；⛔ 假菜单。 */}
            <div className="ide-side-title">
              <span className="ide-side-name">{t('工程文件')}</span>
              <button className="ide-side-act" data-workbench-refresh title={t('刷新清单')} onClick={reload}><span className="codicon codicon-refresh" /></button>
              <button className="ide-side-act" data-workbench-collapse-all title={allOpen ? t('全部折叠') : t('展开全部')}
                onClick={() => {
                  // R368：两节之外**同时**收放树内文件夹（remount 重放 openByDefault——见 treeOpen 注）。
                  setSecOpen(allOpen ? { src: false, doc: false } : { src: true, doc: true });
                  setTreeOpen(!allOpen);
                  setTreeEpoch((e) => e + 1);
                }}><span className="codicon codicon-collapse-all" /></button>
            </div>
            {sideErr && <p className="d" data-workbench-list-error>{t('清单没能读出来：')}{sideErr}</p>}
            {srcTree === null || docTree === null
              ? <p className="d">{t('读取中…')}</p>
              : allEmpty
                ? <p className="d">{t('工程目录里还没有可列的文件。')}</p>
                : (
                  <DndProvider backend={HTML5Backend}>
                    {renderSection('src', srcTree, srcBox, t('源码'))}
                    {renderSection('doc', docTree, docBox, t('文档'))}
                  </DndProvider>
                )}
            {/* 可拖宽度手柄（右缘 4px 竖条・pointer capture 跟手・170–480 夹紧＋localStorage 记住）。 */}
            <div className="ide-side-resizer" data-workbench-side-resizer
              onPointerDown={onResizeDown} onPointerMove={onResizeMove} onPointerUp={onResizeUp} />
          </aside>
        )}
        <div className="ide-editor-host" data-workbench-editor>
          <DockviewReact className="dockview-theme-vs" components={components} onReady={onReady} />
        </div>
        {auxOpen && (
          <aside className="ide-aux" data-workbench-ai>
            <div className="ide-aux-title">{t('AI 面板')}</div>
            <div className="ide-aux-body">
              {/* R363：诚实真内容——AI 助手住在电路画布里（画布上的浮动按钮），这一栏给出真通道
                  （⛔ 死占位句＋零按钮＝假面板；assistant-ui 全套＝P2）。
                  R367／#202：通道改走 ideBus（壳内开画布格——⛔ location.href 整页跳拆壳）。 */}
              <p>{t('AI 助手住在电路画布里：画布上的浮动按钮。')}</p>
              <button className="ide-aux-btn" data-workbench-open-canvas
                onClick={() => requestIdeOpen({ kind: 'canvas', src: null })}>
                <span className="codicon codicon-link" />{t('打开空白画布（AI 助手在线）')}
              </button>
            </div>
          </aside>
        )}
      </div>
      {/* 状态栏左右分区（VS Code 形）——左＝工程目录那句；右＝真颗数读数（宿主清单桥，⛔ 编静态数字）。 */}
      <footer className="ide-statusbar" data-workbench-statusbar>
        <div className="ide-status-left">
          <span>{status?.projectRoot ? t('工程目录：{root}', { root: status.projectRoot }) : t('没能问到工程目录（宿主那头没答）。')}</span>
        </div>
        <div className="ide-status-right">
          {/* R368：sources/docs 现在存整包——状态栏念「列出数」（侧栏真画出来的；帽前真 total
              在节头计数与节尾诚实注那两处说）。 */}
          <span data-workbench-status-counts>{t('{n} 份源码 · {m} 份文档', { n: sources?.sources.length ?? 0, m: docs?.docs.length ?? 0 })}</span>
        </div>
      </footer>
    </div>
  );
}
