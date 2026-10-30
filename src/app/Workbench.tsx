import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { DockviewReact, DockviewApi, DockviewReadyEvent, IDockviewPanelProps } from 'dockview-react';
import 'dockview-react/dist/styles/dockview.css';
import { Tree, type NodeApi } from 'react-arborist';
import { DndProvider } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import { FolderTree, FileText, House } from 'lucide-react';
import { bridgeListDocs, bridgeListSources, bridgeReadSource, bridgeOpenDoc, bridgeStatus, isDesktopShell, type DocsList, type ShellStatus, type SourcesList } from '../lib/host/desktop';
import { getVsCodeApiOrNull } from '../lib/host/vscodeHost';
import Home from './Home';

/**
 * R356／#202（P0 第 2 刀）：dockview 工作台骨架——用户裁决①「全套 dockview」的骨架刀。
 * 五区照 VS Code：左活动栏＋侧边栏（react-arborist 文件树・真数据接 listSources/listDocs）＋
 * 中多标签编辑区（dockview-react・首格欢迎页＝Home 复用・源码只读格）＋右常驻 AI 栏（R358 才从
 * 浮动圆钮迁入——本刀诚实占位，⛔ 画一套假 AI 装上）＋底状态栏（工程目录）。
 * ⚠ 本组件是 app.html 的**第二形态**（欢迎态＝Home・工作台态＝本组件，`#workbench` hash 切换）——
 * ⛔ 新 html 入口：免动 vite 入口表与 tauriMirror 垫片名册（两壳对账锁）的涟漪。
 */

/** 侧边栏树节点（react-arborist 的 data 形状：id 编码种类——`src:`/`doc:` 前缀，激活时分流）。 */
interface TreeNode { id: string, name: string, children?: TreeNode[] }
/** 宿主那句带 `[API_*]` 的失败串原样上屏（裁长度：侧栏⛔ 把布局撑破）。 */
const why = (e: unknown) => String((e as Error)?.message || e).slice(0, 160);

/** 源码只读格：点侧栏的源码节点开的 tab（Monaco 编辑器是 P1 的刀——本刀先只读正文，⛔ 假编辑器）。 */
function SourcePanel(props: IDockviewPanelProps) {
  const [body, setBody] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const path = (props.params as { path?: string } | undefined)?.path ?? '';
  useEffect(() => {
    if (!path) return;
    let live = true;
    setBody(null); setErr(null);
    bridgeReadSource(path)
      .then((r) => { if (live) setBody(r.content); })
      .catch((e) => { if (live) setErr(why(e)); });
    return () => { live = false; };
  }, [path]);
  return (
    <div className="source-view">
      {err
        ? <p className="d" data-workbench-source-error>{t('源码没能读出来：')}{err}</p>
        : <pre>{body ?? t('读取中…')}</pre>}
    </div>
  );
}

/** 欢迎格：Home 整颗复用（hero「打开工程文件夹…」等全在——欢迎页的锚一颗不少）。 */
function WelcomePanel() {
  return <div className="welcome-pane"><Home /></div>;
}

const components = { welcome: WelcomePanel, source: SourcePanel };

export default function Workbench() {
  const [api, setApi] = useState<DockviewApi | null>(null);
  const [sources, setSources] = useState<string[] | null>(null);
  const [docs, setDocs] = useState<string[] | null>(null);
  const [status, setStatus] = useState<ShellStatus | null>(null);
  const [sideErr, setSideErr] = useState<string | null>(null);
  // R359／#202：侧栏显隐（活动栏「资源管理器」那颗点开/收起——VS Code 点同一颗图标折叠侧栏）。
  const [sideOpen, setSideOpen] = useState(true);
  // react-arborist 是虚拟化树：要显式 width/height——侧栏格子真实尺寸用 ResizeObserver 量。
  const sideRef = useRef<HTMLDivElement>(null);
  const [sideSize, setSideSize] = useState<[number, number]>([240, 400]);
  useEffect(() => {
    const el = sideRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSideSize([el.clientWidth, el.clientHeight]));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // R356：工作台是 app 形态（⛔ 首页那套 body padding 48px 陪绑）——进工作台摘 padding，退出去还原。
  useEffect(() => {
    document.body.classList.add('wb-full');
    return () => document.body.classList.remove('wb-full');
  }, []);
  // 桥面读数（与 Home 同款的有界轮询：垫片没亮就等，4 秒后回静态树）。
  useEffect(() => {
    if (!isDesktopShell()) { setSources([]); setDocs([]); return; }
    let live = true;
    const poll = setInterval(() => {
      if (!getVsCodeApiOrNull()) return;
      clearInterval(poll);
      bridgeListSources().then((r: SourcesList) => { if (live) setSources(r.sources); })
        .catch((e) => { if (live) { setSources([]); setSideErr(why(e)); } });
      bridgeListDocs().then((r: DocsList) => { if (live) setDocs(r.docs); })
        .catch((e) => { if (live) { setDocs([]); setSideErr(why(e)); } });
      bridgeStatus().then((s: ShellStatus) => { if (live) setStatus(s); })
        .catch(() => { if (live) setStatus(null); });
    }, 120);
    const kill = setTimeout(() => clearInterval(poll), 4000);
    return () => { live = false; clearInterval(poll); clearTimeout(kill); };
  }, []);
  const onReady = (e: DockviewReadyEvent) => {
    setApi(e.api);
    e.api.addPanel({ id: 'welcome', component: 'welcome', title: t('欢迎') });
  };
  // 侧栏激活分流：源码→只读格（去重：已开的格聚焦）；文档→doc.html 编辑器（既有主人，⛔ 假编辑格）。
  const onActivate = (node: NodeApi<TreeNode>) => {
    const id = node.id;
    if (id.startsWith('src:')) {
      const path = id.slice(4);
      const existing = api?.getPanel(id);
      if (existing) { existing.focus(); return; }
      api?.addPanel({ id, component: 'source', title: path, params: { path } });
    } else if (id.startsWith('doc:')) {
      bridgeOpenDoc(id.slice(4)).catch(() => { /* 打不开由 doc.html 那头的失败面说——侧栏⛔ 顶替 */ });
    }
  };
  const tree: TreeNode[] | null = sources === null || docs === null ? null : [
    { id: 'root:src', name: t('源码'), children: sources.map((s) => ({ id: `src:${s}`, name: s })) },
    { id: 'root:doc', name: t('文档'), children: docs.map((d) => ({ id: `doc:${d}`, name: d })) },
  ];
  return (
    <div className={'workbench' + (sideOpen ? '' : ' wb-noside')} data-workbench-root>
      {/* R359／#202：活动栏可点（VS Code 形）——「资源管理器」那颗点开/收起侧栏（再点一次折叠）；
          ⛔ 假装饰图标（R356 那两颗点不动的 span 退役；AI 那颗等迁入刀再加真功能）。 */}
      <nav className="wb-activitybar" data-workbench-activitybar>
        <button className={'wb-ab-btn' + (sideOpen ? ' wb-ab-active' : '')} data-workbench-toggle-sidebar
          title={t('资源管理器')} onClick={() => setSideOpen((v) => !v)}><FolderTree size={22} /></button>
        <button className="wb-ab-btn" title={t('回到欢迎页')} onClick={() => { location.hash = ''; }}><House size={20} /></button>
      </nav>
      {sideOpen && (
        <aside className="wb-sidebar" data-workbench-sidebar ref={sideRef}>
          <div className="wb-side-title">{t('工程文件')}</div>
          {sideErr && <p className="d" data-workbench-list-error>{t('清单没能读出来：')}{sideErr}</p>}
          {tree === null
            ? <p className="d">{t('读取中…')}</p>
            : tree.every((n) => (n.children ?? []).length === 0)
              ? <p className="d">{t('工程目录里还没有可列的文件。')}</p>
              : (
                <DndProvider backend={HTML5Backend}>
                  <Tree data={tree} width={sideSize[0]} height={sideSize[1]} onActivate={onActivate} rowHeight={26} indent={16}>
                    {(p: { node: NodeApi<TreeNode>, style: object, dragHandle?: React.Ref<HTMLDivElement> }) => (
                      <div className={'wb-node' + (p.node.isLeaf ? '' : ' wb-node-dir')} style={p.style} ref={p.dragHandle}>
                        {p.node.isLeaf ? <FileText size={14} /> : <FolderTree size={14} />}
                        <span className="wb-node-name">{p.node.data.name}</span>
                      </div>
                    )}
                  </Tree>
                </DndProvider>
              )}
        </aside>
      )}
      <main className="wb-editor" data-workbench-editor>
        <DockviewReact className="dockview-theme-vs" components={components} onReady={onReady} />
      </main>
      <aside className="wb-ai" data-workbench-ai>
        <div className="wb-ai-title">{t('AI 面板')}</div>
        <p className="d">{t('AI 面板将从画布的浮动按钮迁入这一栏（R358）；现在仍从画布进入。')}</p>
      </aside>
      {/* R359／#202：状态栏左右分区（VS Code 形）——左＝工程目录那句；右＝真颗数读数
          （源码/文档，宿主清单桥的真读数——⛔ 编静态数字）。 */}
      <footer className="wb-statusbar" data-workbench-statusbar>
        <div className="wb-status-left">
          <span>{status?.projectRoot ? t('工程目录：{root}', { root: status.projectRoot }) : t('没能问到工程目录（宿主那头没答）。')}</span>
        </div>
        <div className="wb-status-right">
          <span data-workbench-status-counts>{t('{n} 份源码 · {m} 份文档', { n: sources?.length ?? 0, m: docs?.length ?? 0 })}</span>
        </div>
      </footer>
    </div>
  );
}
