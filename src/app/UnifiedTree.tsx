/**
 * R387／#202：三栏①「资源管理器」——当前打开文件夹的**全量**文件树（仿 VS Code 装扩展后侧栏的
 * 第一节，排「编译源码」「沙盒文档」两节之前）。与 R368 两节（buildExplorerTree 平铺合成）的
 * 本质分岔：**懒加载**——childrenOf 一次只取一目录的直接子层（⛔ 一次拉全仓：node_modules 会炸，
 * 懒是硬要求），树数据由目录缓存派生：
 *   缓存＝cacheRef（Map<dirRel, ChildrenList>，''＝工程根）＋cacheVersion 计数器驱动重派生；
 *   展开未载目录 → onToggle 链 fetchDir(rel) → 并入缓存 → useMemo 重派生该层；
 *   刷新（侧栏「刷新清单」reloadSignal／节头刷新钮 refreshTick）＝清缓存重取根；
 *   文件操作/拖拽后的失效＝invalidateDirs（目录前缀摘除＋重取已载层）——ExplorerOps 的 onChanged
 *   与本组件 onMove 都汇到这一颗（⛔ 第二套刷新）。
 * 多选＋拖拽＝react-arborist 4.0.1 自带（dist 实读裁决，⛔ 自管 Set）：
 *   - 多选：DefaultRow 的 node.handleClick 已处理 Ctrl/Meta（selectMulti）与 Shift（selectContiguous），
 *     Ctrl+A 全选在 DefaultContainer——本组件只提供 `selection` 快照（右键那一刻 tree.selectedIds）
 *     给菜单信封，行渲染吃 node.isSelected（arborist 自重渲染）。
 *   - 拖拽：行天生 drag source＋drop target（RowContainer 接 useDragHook/useDropHook）；拖选中行＝
 *     dragIds 带全选集（drag-hook.js：`tree.isSelected(node.id) ? Array.from(ids) : [node.id]`——
 *     多选拖必须全带，天然满足）；落点经 computeDrop → onMove({ dragIds, parentId, index })，
 *     index===null＝落在目录正中（highlight cursor）、否则＝行间线（落进该父目录）；拖目录进自己
 *     子树由 arborist canDrop 先挡（tree-api.js：isDescendant 拒）——本组件再挡一道诚实报错。
 *     视觉反馈＝内置拖拽预览（DefaultDragPreview：行影＋多选计数角标）＋落点行 willReceiveDrop
 *     高亮（.ide-node-drop）＋行间线光标（DefaultCursor 自带内联样式）。
 * 文件点击分流：.djs→文档格（onOpenDoc），其余→编辑器格（onOpenFile→IdeShell.openSource——
 *   ⛔ 前端预判域界：readSource 射程只认编译域＋.djs（protocol.rs is_bridge_readable），域外文件
 *   点击＝源码格把宿主 why 原文亮成诚实脸（「红灯上报①」的裁决退路）。
 * ⚠ 本文件⛔ import IdeShell（回环）——量高的 useElementSize 在此复制一份（原版注释见 IdeShell）。
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ComponentProps, type CSSProperties, type DragEvent as RDragEvent, type MouseEvent as RMouseEvent } from 'react';
import { Tree, type NodeApi, type TreeApi } from 'react-arborist';
import { t } from '../i18n';
import { bridgeChildrenOf, bridgeCopyPath, bridgeCreateFile, bridgeDeletePath, bridgeRenamePath, bridgeWriteTextFile } from '../lib/host/desktop';
import ExplorerOps, { conflictFreeCopyName, type ExplorerOpRequest } from './ExplorerOps';
import { dragTargetPath, isDescendantTarget, relOfUnifiedDir, relOfUnifiedId, relOfUnifiedLeaf, type UnifiedNode } from './explorerTree';
// B12：自动 reveal 的纯算子（祖先链——懒树逐层展开序）。
import { revealAncestorDirs } from './explorerReveal';
import { showPick } from './quickInput/quickInputService';
// B81：树展开状态持久记忆（目录 open 集——纯逻辑住 treeOpenMemory.ts，⛔ 本组件再写档判据）。
import { readTreeOpenBook, writeTreeOpenBook } from './treeOpenMemory';
import { recordNoticeHistory } from './noticeService';   // B83：错误句同步历史面（包 flash 一处）
// 用户反馈④（2026-11-16）：目录读失败分流判官（externalChange 的 classifyDiskError 唯一主人——
// 已删/改名目录的「行撤走」分支靠它认 os error 2；⛔ 本文件再写第二份 os error 判据）。
import { classifyDiskError } from './externalChange';
import { clearDraggingLeaves, isDocRel, setDraggingLeaves } from './dragOpen';
// B72：外部 OS 文件拖进本节＝拷进来（判据/流程住 externalDrop.ts——⛔ 本节与编辑区各抄一份）。
import { copyOsFilesIntoProject, copyOutcomeLine, dropDirOfRowId, makeDropWriter } from './externalDrop';
// 取父目录只许转发主人（r90 单主闸：⛔ 本文件再手写形状）。
import { parentDir as parentDirOf } from '../lib/vpath';
// U2/F11：绑定完整性观察引擎（树徽标/面板行共用一本账——装载挂钩与失效挂钩都汇这一颗）。
import * as bindingWatch from './bindingWatch';
import { useSyncExternalStore } from 'react';
import { errorText } from './errorText';
import IdeError from './IdeError';

/** R1040：宿主失败串不再原样上屏——统一交给 IdeError 翻人话，`[CODE]` 只进技术详情。 */
/** 文件图标按扩展名分流（codicons——.djs 电路文档/编译域源码/json/markdown/其余通用文件）。 */
const iconOf = (rel: string) => {
  if (/\.djs$/i.test(rel)) return 'codicon-circuit-board';
  if (/\.(v|sv|svh|vh)$/i.test(rel)) return 'codicon-file-code';
  if (/\.json$/i.test(rel)) return 'codicon-json';
  if (/\.md$/i.test(rel)) return 'codicon-markdown';
  return 'codicon-file';
};
/** 量一颗元素的真实尺寸（react-arborist 虚拟化树要显式 width/height；IdeShell 同款，⛔ import 回环）。 */
function useElementSize<T extends HTMLElement>(relayoutKey?: boolean) {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<[number, number]>([220, 300]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // R454：clientWidth/Height 是**取整值**（显示缩放下真盒 248.5px 被进成 249）——拿它当
    // react-window 的显式 width/height 回喂进 overflow:auto 的本盒＝恒溢出 0.5px → 竖/横滚动条
    // 级联闪现 → client 缩 → RO 再触发 → 再回喂……无界自旋（实测 .ide-sec-body 在 479×249 ↔
    // 473×243 每 ~23ms 交替，u/src/doc 三节树 ≈174 次/秒重渲染——renderRow 身份每渲染必变 ⇒
    // 全部行 DOM 高频拆装 ⇒ Chromium 不给「按住期间行元素被换」的手势合成 click（点文件夹
    // 展不开的真凶）＋渲染进程被拖到 setTimeout(3) 只剩 ~27Hz 直至楔死）。contentRect 保分数
    // 亚像素（248.5 喂 248.5＝严丝合缝不溢出）——自旋断根；盒无 padding（有则 contentRect
    // 恰为本盒内容区，语义仍对）。
    const ro = new ResizeObserver((entries) => {
      const r = entries[entries.length - 1].contentRect;
      setSize([r.width, r.height]);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [relayoutKey]);
  return { ref, size };
}

interface UnifiedTreeProps {
  /** 节开合（IdeShell 的 secOpen.u——侧栏「折叠全部」三节同收放，主人住在壳）。 */
  open: boolean;
  onToggleOpen: () => void;
  /** R667aj：节头「全部折叠」——重挂树回全收（调用方管 treeEpoch 与展开记忆清档）。 */
  onCollapseAll?: () => void;
  /** remount 重放折叠态（「折叠全部」——R368 treeEpoch 同款机制：arborist 的 openByDefault 只在
   *  挂载建树那一刻读，key 换代＝整颗重挂回全收）。缓存活在 Tree 外（cacheRef），重挂不重拉。 */
  treeEpoch: number;
  /** 清缓存重取根（侧栏「刷新清单」reload() bump 这颗——与节头刷新钮 refreshTick 汇合同一 effect）。 */
  reloadSignal: number;
  /** 工程根（复制路径拼绝对路径用——透传给 ExplorerOps）。 */
  projectRoot: string | null;
  /** 文件点击的格分流（IdeShell 的 openSource/openDoc 主人——⛔ 两处各写一遍开格链）。 */
  onOpenFile: (rel: string) => void;
  onOpenDoc: (rel: string) => void;
  /** B32：单击预览分流（VS Code explorer 单反手——双击/Enter 才走 onOpenFile 正式开）；
   *  缺省＝退回 onOpenFile（调用方不接＝旧行为不变）。 */
  onPreviewFile?: (rel: string) => void;
  /** 改名成功回调（ExplorerOps 透传——已开的源码格/画布格随迁 retarget，R370 同款）。 */
  onSourceRenamed?: (from: string, to: string) => void;
  /** 改名**前**守卫（61-2：脏 .djs 文档格先存后改；false＝取消）。 */
  beforeSourceRename?: (from: string, to: string) => Promise<boolean>;
  /** 树内文件操作真落了盘（增/删/改/拖/贴）那一枪——状态栏颗数这类**树外读数**的刷新腿
   *  （r369 [s1] 实证：R387 懒树换代把这颗腿弄丢了＝删完档状态栏照念旧数）。角色切换
   *  （onChanged undefined 那支＝⛔ 动盘）不点这颗。 */
  onFsChanged?: () => void;
  /** R421／批次⑫-A③：共享 react-dnd manager（IdeShell 从根 DndProvider 现取递入）。arborist 的
   *  TreeProvider 内建 DndProvider——不给 dndManager 它就自造 HTML5Backend 第二实例＝崩壳
   *  （why 全注见 IdeShell 那颗）。 */
  dndManager?: ComponentProps<typeof Tree<UnifiedNode>>['dndManager'];
  /** B12：自动 reveal 请求（活动格切换时 IdeShell 递入——tick 区分同 rel 连击）。 */
  revealRequest?: { rel: string; tick: number } | null;
  /** R466（用户验收③）：顶部菜单「文件▸新建文件/新建文件夹」的外部触发信封（IdeShell 递入——
   *  壳先把侧栏开到 explorer 档再递；tick 区分同款连击）。树把**同一颗 opReq 主人**接走
   *  （ExplorerOps openNamePrompt 复用——⛔ 第二套新建流程）；落枪后回执 onExternalOpDone
   *  让壳清信封（换档 remount ⛔ 重放旧信封再弹一次输入框）。 */
  externalOp?: { direct: 'new-file' | 'new-folder'; tick: number } | null;
  /** externalOp 落枪回执（壳清信封用）。 */
  onExternalOpDone?: () => void;
  /** 4-①：文件过滤（只滤**文件**——目录恒显示〔往下钻的路⛔ 断〕；缺省＝全量〔资源管理器节〕）。
   *  src 节＝编译域（.v/.sv/.vh）、doc 节＝.djs——两节与资源管理器节同吃这颗懒加载链，
   *  200 颗平铺帽整族退役（旧 listSources/listDocs 帽外文件树里真没有的那口锅）。 */
  fileFilter?: (rel: string) => boolean;
  /** 节名（缺省＝资源管理器）。 */
  sectionName?: string;
  /** 节锚（data-workbench-section 值——缺省 'u'；过滤节给 'src'/'doc'）。 */
  sectionId?: string;
}

export default function UnifiedTree({ open, onToggleOpen, onCollapseAll, treeEpoch, reloadSignal, projectRoot, dndManager, revealRequest, externalOp, onExternalOpDone, onOpenFile, onOpenDoc, onPreviewFile, onSourceRenamed, beforeSourceRename, onFsChanged, fileFilter, sectionName, sectionId }: UnifiedTreeProps) {
  /** 目录缓存（''＝根）——ref＋版本计数：缓存突变走 cacheRef.current（同步可读，粘贴让位命名要
   *  现场查同层实名）＋bumpCache() 递增计数触发派生重算（⛔ setState 存 Map：突变要在事件链里
   *  同步可见，异步 setState 的旧值会让让位命名撞车）。 */
  const cacheRef = useRef(new Map<string, import('../lib/host/desktop').ChildrenList>());
  const [cacheEpoch, bumpCache] = useReducer((n: number) => n + 1, 0);
  // U2/F11：绑定账订阅（版本号当快照——引擎落账即 bump，行徽标随派生重渲染）。
  useSyncExternalStore(bindingWatch.subscribe, bindingWatch.getVersion);
  const treeApi = useRef<TreeApi<UnifiedNode> | null>(null);
  const [opReq, setOpReq] = useState<ExplorerOpRequest | null>(null);
  /** 节尾 transient 错误脸（加载失败/拖拽失败——6s 自退，ExplorerOps flash 同形）。
   *  B83：错误句同步进通知历史（就地行 6s 会退——铃铛里查得到「刚才哪颗没做成」；⛔ 弹 toast
   *  双呈吵）。包一处＝全族入座。 */
  const [err, setErr] = useState<string | null>(null);
  const errTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = useCallback((s: string) => {
    recordNoticeHistory(s, 'error');   // B83：历史面同步（⛔ toast——就地行已呈）
    if (errTimer.current) clearTimeout(errTimer.current);
    setErr(s);
    errTimer.current = setTimeout(() => setErr(null), 6000);
  }, []);
  useEffect(() => () => { if (errTimer.current) clearTimeout(errTimer.current); }, []);
  /** 在途去重（arborist 对同目录的开合链/StrictMode 双 effect 都可能重复拉——inflight 挡住）。 */
  const inflight = useRef(new Set<string>());
  const fetchDir = useCallback((rel: string, force = false) => {
    if (!force && (cacheRef.current.has(rel) || inflight.current.has(rel))) return;
    inflight.current.add(rel);
     bridgeChildrenOf(rel)
      .then((c) => {
        inflight.current.delete(rel);
        cacheRef.current.set(rel, c);
        // U2/F11：清单落地那一刻喂可绑域文件（引擎自己筛——⛔ 在这里判域界第二遍）。
        bindingWatch.onDirsLoaded(rel, c.files.map((f) => f.rel));
        bumpCache();
      })
      .catch((e) => {
        inflight.current.delete(rel);
        // 用户反馈④（2026-11-16）：目录「在盘上没了」（os error 2＝被删/改名的旧路径）＝真话是
        // **行撤走**（⛔ 错误脸——「没能读出来」被用户读成「树把我的文件屏蔽了」）。根（''＝工程根）
        // 不在此列——根读不出来是真故障，错误脸照旧说真话。父层强制重读＝旧目录行随父清单一起
        // 消失；父链严格变短、根恒在＝收口（⛔ 无封顶上飘）。真读失败（拒绝访问等）错误脸原样。
        const raw = String((e as Error)?.message || e);
        if (rel !== '' && classifyDiskError(raw) === 'deleted') {
          cacheRef.current.delete(rel);
          bumpCache();
          fetchDir(parentDirOf(rel), true);
          return;
        }
        flash(t('此目录没能读出来：{msg}', { msg: errorText(e) }));
        bumpCache();
      });
  }, [flash]);
  /** 清缓存重取：根＋**全部已载层**（可见目录保持可见——r421 抓的真 bug：旧 '' 支只重取根，
   *  展开中的目录被清成空白＝「根层文件移动/刷新后，开着的文件夹行内容凭空消失」——ghost 行
   *  的反面：真行没了。刷新链（reloadSignal/refreshTick）与 invalidateDirs(['']) 共用这一颗）。 */
  const clearAndRefetch = useCallback(() => {
    const had = [...cacheRef.current.keys()];
    cacheRef.current.clear();
    bindingWatch.invalidateAll();   // U2/F11：整本账随缓存重开（fetchDir 落地自会再喂）
    fetchDir('', true);
    for (const k of had) if (k !== '') fetchDir(k, true);
  }, [fetchDir]);
  // 刷新＝清缓存重取根＋已载层（reloadSignal＝侧栏「刷新清单」；refreshTick＝节头刷新钮——同一 effect 汇合）。
  const [refreshTick, setRefreshTick] = useState(0);
  useEffect(() => {
    clearAndRefetch();
  }, [reloadSignal, refreshTick, clearAndRefetch]);
  /** 文件操作/拖拽后的失效链（ExplorerOps onChanged 与本组件 onMove 的共同落点）：目录前缀摘除
   *  （段界对齐 'sub' ⛔ 咬到 'subx'）＋已载层重取（可见目录保持可见）；['']＝全清重取（见上）。 */
  const invalidateDirs = useCallback((dirs: string[]) => {
    if (dirs.length === 0) return;
    if (dirs.includes('')) {
      clearAndRefetch();
      return;
    }
    const dropped: string[] = [];
    for (const d of dirs) {
      bindingWatch.dropDir(d);   // U2/F11：账先摘（重扫交给下面 fetchDir 落地再喂——⛔ 双跑）
      const pfx = d + '/';
      for (const k of [...cacheRef.current.keys()]) {
        if (k === d || k.startsWith(pfx)) { dropped.push(k); cacheRef.current.delete(k); }
      }
    }
    bumpCache();
    for (const k of dropped) fetchDir(k, true);
  }, [fetchDir, clearAndRefetch]);
  /** 树数据派生（缓存 → UnifiedNode[]；未载目录＝children [] 占位——internal 行照画，展开那一刻
   *  onToggle 去拉）。节头计数＝根层列出数（懒树没有全仓 total 可念——诚实注在截断目录的 note 行）。
   *  4-①：fileFilter 只滤文件（目录恒显示＝往下钻的路不断）；计数同滤（⛔ 念出看不见的颗数）。 */
  const { treeData, rootCount } = useMemo(() => {
    const build = (rel: string): UnifiedNode[] => {
      const c = cacheRef.current.get(rel);
      if (!c) return [];
      const out: UnifiedNode[] = [];
      for (const d of c.dirs) out.push({ id: `dir:u:${d.rel}`, name: d.name, children: build(d.rel) });
      for (const f of c.files) { if (fileFilter && !fileFilter(f.rel)) continue; out.push({ id: `u:${f.rel}`, name: f.name }); }
      if (c.truncated) out.push({ id: `note:${rel}`, name: '', note: true, noteCount: c.dirs.length + c.files.length });
      return out;
    };
    const root = cacheRef.current.get('');
    const rootVisible = root ? root.dirs.length + root.files.filter((f) => !fileFilter || fileFilter(f.rel)).length : 0;
    return { treeData: build(''), rootCount: rootVisible };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 依赖＝缓存版本计数（cacheRef 刻意⛔ 进 deps——ref 恒等）；fileFilter 是渲染期稳定引用
  }, [cacheEpoch, reloadSignal]);
  /** 展开链：arborist 真开合后回调（dist 实读：dispatch 在前）——开且未载 → 拉；合 → no-op。
   *  B81：同拍戳展开记忆防抖（读 openState 全账——reveal 链〔B12〕的自动展开也随账入座）。 */
  const openSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const secId = sectionId ?? 'u';   // B81：档键节段（⛔ optional 直喂——L472 data 锚同族缺省）
  const scheduleOpenSave = useCallback(() => {
    if (openSaveTimer.current) clearTimeout(openSaveTimer.current);
    openSaveTimer.current = setTimeout(() => {
      openSaveTimer.current = null;
      const api = treeApi.current;
      if (!projectRoot || !api) return;
      const map = (api.openState ?? {}) as Record<string, boolean>;
      const out: Record<string, boolean> = {};
      for (const [id, on] of Object.entries(map)) if (on && id.startsWith('dir:u:')) out[id] = true;
      writeTreeOpenBook(projectRoot, secId, out);
    }, 400);
  }, [projectRoot, secId]);
  useEffect(() => () => { if (openSaveTimer.current) clearTimeout(openSaveTimer.current); }, []);
  const onToggle = useCallback((id: string) => {
    if (!id.startsWith('dir:u:')) return;
    if (treeApi.current?.isOpen(id)) fetchDir(relOfUnifiedDir(id));
    scheduleOpenSave();
  }, [fetchDir, scheduleOpenSave]);
  /* ── B81：展开记忆回放（VS Code explorer 展开态对照——关掉重开树还开着上次那几层）─────────────
   * 铺账：Tree 的 initialOpenState＝记忆档（mount/treeEpoch remount 时读——「折叠全部」清档后
   *   remount＝全收，语义一致）；补拉：open 集里未载目录逐个 fetchDir（幂等在途去重；帽 300——
   *   用户手开的几层，量天然小）。⛔ 拉完再 dispatch open——reducer 记账 ⛔ 校验行在场（B12 同款
   *   底气），行载入了自动呈开。 */
  const initialOpenState = useMemo(
    () => (projectRoot ? readTreeOpenBook(projectRoot, secId) : {}),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- treeEpoch 刻意进：折叠全部 remount 重读档（档已被清＝全收）
    [projectRoot, secId, treeEpoch],
  );
  useEffect(() => {
    if (!open || !projectRoot) return;
    const book = readTreeOpenBook(projectRoot, secId);
    const ids = Object.keys(book).filter((k) => book[k] && k.startsWith('dir:u:')).slice(0, 300);
    for (const id of ids) fetchDir(relOfUnifiedDir(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 回放拍＝节开/根换/remount（fetchDir 幂等去重 ⛔ 重复拉）
  }, [open, projectRoot, secId, treeEpoch]);
  /* ── B12：自动 reveal 活动文件（VS Code explorer.autoReveal 缺省开）────────────────────────
   * 拍 1（请求来）：祖先目录逐层 fetchDir（幂等在途去重）＋treeApi.open 记账——arborist 的 open
   *   状态与数据解耦（reducer 记账⛔ 校验行在场，R369「initialOpenState 铺底＋重放」同款底气）；
   *   select/scrollTo ⛔ 这拍做——行可能还没载（懒树），押时序＝「时灵时不灵」的温床。
   * 拍 2（渲染后驱动）：pendingReveal 挂着，每拍**缓存版本**（fetchDir 落一格＝bumpCache＝再跑）
   *   查行真在场（treeApi.get）才 select＋scrollTo 收账；tries 住 ref（⛔ 进 state——set 它自身
   *   触发重跑＝自旋烧帽）；试拍帽＝链长＋2 拍放弃（文件被删/目录被截断帽咬＝reveal 失败）——
   *   **静默**（增强不是承诺，⛔ 错误脸吵用户——VS Code 同款）。 */
  const [pendingReveal, setPendingReveal] = useState<string | null>(null);
  const revealTries = useRef(0);
  const revealCap = useRef(0);
  useEffect(() => {
    if (!revealRequest || !open) return;
    const dirs = revealAncestorDirs(revealRequest.rel);
    for (const d of dirs) {
      fetchDir(d);
      treeApi.current?.open(`dir:u:${d}`);
    }
    revealTries.current = 0;
    revealCap.current = dirs.length + 2;
    setPendingReveal(`u:${revealRequest.rel}`);
  }, [revealRequest, open, fetchDir]);
  // R466（用户验收③）：外部新建信封落枪——同一颗 opReq 主人（节头动作钮同形：nodeId=null＝
  // 节根/工程根落点，ExplorerOps openNamePrompt 接手）。extOpTick ref 挡重放（tick 消费过＝
  // StrictMode 双 effect/换档 remount 都⛔ 再弹一次输入框）；落枪即回执（壳清信封）。
  const extOpTick = useRef(0);
  useEffect(() => {
    if (!externalOp || externalOp.tick === extOpTick.current) return;
    extOpTick.current = externalOp.tick;
    setOpReq({ kind: 'u', nodeId: null, direct: externalOp.direct });
    onExternalOpDone?.();
  }, [externalOp, onExternalOpDone]);
  useEffect(() => {
    if (!pendingReveal || !treeApi.current) return;
    if (treeApi.current.get(pendingReveal)) {
      treeApi.current.select(pendingReveal);
      treeApi.current.scrollTo(pendingReveal);
      setPendingReveal(null);
      return;
    }
    revealTries.current += 1;
    if (revealTries.current >= revealCap.current) setPendingReveal(null);   // 帽：reveal 失败静默收账
  }, [pendingReveal, cacheEpoch]);
  /** 点击分流：诚实注伪行⛔ 激活；目录＝toggle（R368 同款——arborist handleClick 只 select+activate）；
   *  文件＝.djs→文档格、其余→编辑器格（⛔ 前端预判域界——域外＝源码格里的宿主诚实脸，见头注）。
   *  B32：源码叶＝**预览开**（arborist 4.0.1 单击即 activate——VS Code 单反手的落点；双击转正
   *  在行 onDoubleClick）；.djs 文档格单例无预览槽——单/双击同走正式开。 */
  const onActivate = (node: NodeApi<UnifiedNode>) => {
    const id = node.id;
    if (id.startsWith('note:')) return;
    if (id.startsWith('dir:u:')) { node.toggle(); return; }
    if (id.startsWith('u:')) {
      const rel = relOfUnifiedLeaf(id);
      if (isDocRel(rel)) onOpenDoc(rel);
      else (onPreviewFile ?? onOpenFile)(rel);
    }
  };
  /** B32：双击行＝转正（VS Code「双击 Keep Open」——activate 两击只到预览聚焦，转正靠这颗）。 */
  const onRowDoubleClick = (node: NodeApi<UnifiedNode>) => {
    const id = node.id;
    if (id.startsWith('u:')) {
      const rel = relOfUnifiedLeaf(id);
      if (!isDocRel(rel)) onOpenFile(rel);
    }
  };
  /* ── R421／批次⑫-A：拖拽语义（Ctrl=复制/Shift=移动 VS Code 口径・同名询问・非法目标禁止光标）──
   * arborist 的 onMove 回调⛔ 带键态——容器 capture dragover 记最后一发（drop 在 dragover 之后，
   * 落锤那一刻的修饰键即此值）；被拖 rels＝行 dragstart 记（arborist dragIds 同式：选中＝全选集、
   * 未选中＝仅本颗）；nodrop 类＝DOM 直写（光标态⛔ 参与渲染语义，⛔ 进 state）。 */
  const dragMod = useRef<{ ctrl: boolean; shift: boolean } | null>(null);
  const draggingRels = useRef<string[] | null>(null);
  const nodropRow = useRef<HTMLElement | null>(null);
  const clearNodrop = useCallback(() => {
    if (nodropRow.current) { nodropRow.current.classList.remove('ide-node-nodrop'); nodropRow.current = null; }
  }, []);
  /** 拖拽落点（arborist onMove——dragIds 已带全选集，见头注）：逐颗移动到目标目录（Ctrl＝复制）；
   *  原位 no-op；拖目录进自己子树＝诚实报错（arborist canDrop 先挡＝⛔ 走到这，这道是共盘/换宿主
   *  后的第二道护栏）；**同名冲突＝showPick 询问覆盖/重命名/取消（⛔ 静默）**——覆盖只给文件→文件
   *  （目录覆盖＝merge 语义本刀⛔）；覆盖移动＝copy(overwrite)+删源（⛔ 先删目标再移：移失败＝目标
   *  丢，copy+删失败面＝至多多一份拷贝）；取消/Esc＝跳该颗（树不动）；失败收集进错误脸（⛔ 一颗
   *  失败全停）；成功后失效各源父目录＋目标目录（失败颗照样重取＝视觉回滚——⛔ arborist 本地
   *  乐观移动，drop() 只回调 onMove，树数据恒由缓存派生，RPC 没成＝树根本不动）。 */
  const onMove = (args: { dragIds: string[]; parentId: string | null }) => {
    const mod = dragMod.current;
    dragMod.current = null;
    const copy = !!mod?.ctrl; // Ctrl＝复制；Shift/无键＝移动（VS Code 口径缺省移动）。
    const target = args.parentId ? relOfUnifiedDir(args.parentId) : '';
    void (async () => {
      const failures: string[] = [];
      // R497（wb39 C-1）：半边脸台账——覆盖移动是 copy 先落、删源后走（头注的安全序：删源
      // 失败至多多一份拷贝）。copy 落了而源没删＝盘上现在是两份，⛔ 混进「没能移动」装源没动过。
      const partials: string[] = [];
      const dirs = new Set<string>([target]);
      // hunt-M12：「有真落定才刷」的真标志——dirs 初始化含 target＝恒非空（旧判据 `dirs.size > 0`
      //  恒真＝零成功〔全败/全跳/冲突全取消〕也 onFsChanged＋invalidateDirs 空刷，与头注
      //  「有真落定才点（零成功＝零落盘＝⛔ 空刷状态栏）」自相矛盾）。
      let landed = false;
      // 目标层实名直读（冲突预检要现场真值——同 ExplorerOps 粘贴让位的直读先例；读不出＝⛔ 预检，
      // 撞名由宿主拒单进错误脸，⛔ 拿旧缓存冒充同层清单）。
      let existing: Map<string, 'dir' | 'file'> | null = null;
      try {
        const c = await bridgeChildrenOf(target);
        existing = new Map([
          ...c.dirs.map((d): [string, 'dir'] => [d.name, 'dir']),
          ...c.files.map((f): [string, 'file'] => [f.name, 'file']),
        ]);
      } catch { /* 预检缺位＝宿主兜底（见上） */ }
      for (const id of args.dragIds) {
        const rel = relOfUnifiedId(id);
        if (rel === null || id.startsWith('note:')) continue;
        const name = rel.split('/').pop() || rel;
        let to = dragTargetPath(rel, target);
        if (to === rel) continue; // 原位拖放＝no-op（VS Code 同款）。
        if (isDescendantTarget(rel, target)) {
          failures.push(`${name}：${t('不能把文件夹移进它自己里面。')}`);
          continue;
        }
        let overwrite = false;
        let copyLanded = false;   // R497（wb39 C-1）：copy 已落盘、删源未走的中间态
        const hit = existing?.get(name);
        if (hit) {
          const canOverwrite = !id.startsWith('dir:u:') && hit === 'file';
          const renamed = conflictFreeCopyName(name, new Set(existing?.keys() ?? []));
          const pick = await showPick({
            title: t('目标目录已有同名项「{name}」——要覆盖、重命名还是取消？', { name }),
            items: [
              ...(canOverwrite ? [{ id: 'overwrite', label: t('覆盖'), description: to }] : []),
              { id: 'rename', label: t('重命名'), description: dragTargetPath(renamed, target) },
              { id: 'cancel', label: t('取消') },
            ],
            anchor: 'drag-conflict',
          });
          if (!pick || pick.id === 'cancel') continue; // 取消/Esc＝跳该颗（⛔ 任何 RPC、树不动）。
          if (pick.id === 'overwrite') overwrite = true;
          else to = dragTargetPath(renamed, target);
        }
        try {
          if (copy) await bridgeCopyPath(rel, to, overwrite ? true : undefined);
          else if (overwrite) {
            await bridgeCopyPath(rel, to, true);
            copyLanded = true;   // 目标已落——下面删源若炸＝盘上两份（wb39 C-1 要分脸）
            await bridgeDeletePath(rel);
          } else await bridgeRenamePath(rel, to);
          dirs.add(parentDirOf(rel));
          landed = true;   // M12：真落定一颗才记（零成功＝两刷都不跑）
          // 审查 P2：批量拖的冲突预检随推进更新——第一颗落定后目标层已多一颗，下一颗同名必须
          // 撞进询问（⛔ 拿拖拽开始时的旧清单当真值：第二颗直接撞宿主拒单进错误脸）。
          // 覆盖＝to 即原名，set 幂等无变化；重命名/普通落定把新名挂账。
          existing?.set(to.split('/').pop() || to, id.startsWith('dir:u:') ? 'dir' : 'file');
        } catch (e) {
          // R497（wb39 C-1）：删源失败＝目标已是两份——单说「没能移动」会让用户以为这颗没动、
          // 源还在原处（树不刷更坐实误读）。且目标层已真落盘：landed 照记（要刷），⛔ 装没发生。
          if (copyLanded) {
            landed = true;
            partials.push(`${name}：${errorText(e)}`);
          } else failures.push(`${name}：${errorText(e)}`);
        }
      }
      // R497（wb39 C-1）：半边脸单独点名（与全败那句并进同一条 flash——单 toast 后盖前）。
      if (failures.length > 0 || partials.length > 0) {
        const msgs: string[] = [];
        if (failures.length > 0) {
          msgs.push((copy ? t('有 {n} 颗没能复制：', { n: failures.length }) : t('有 {n} 颗没能移动：', { n: failures.length }))
            + failures.slice(0, 3).join('；') + (failures.length > 3 ? '…' : ''));
        }
        if (partials.length > 0) {
          msgs.push(t('有 {n} 颗覆盖移动删源失败——目标已是两份，请手动处理源：', { n: partials.length })
            + partials.slice(0, 3).join('；') + (partials.length > 3 ? '…' : ''));
        }
        flash(msgs.join(' ｜ '));
      }
      // M12：有真落定才两刷（零成功＝零落盘＝⛔ 空刷状态栏——头注原话；旧码 dirs 恒非空＝恒刷）
      if (landed) {
        onFsChanged?.();
        invalidateDirs([...dirs]);
      }
    })();
  };
  // 节体容器尺寸（虚拟化树要显式高；折叠再展开时 relayoutKey 变化重挂 ResizeObserver）。
  const box = useElementSize<HTMLDivElement>(open);
  /* ── B72：外部 OS 文件拖进本节＝拷进来（VS Code explorer 同款——落目录行进那颗、落文件行进其父、
   *  落空白＝工程根）。判据＝types 含 Files（页内 arborist 拖拽恒不含——⛔ 抢链）；读文/判二进制/
   *  createFile 流程住 externalDrop（与编辑区共用一颗）。stopPropagation＝窗级兜底（dragOpen 的
   *  「其余面不接受拖放」告知）不抢这区。 */
  const [osOver, setOsOver] = useState(false);
  const onOsDragOver = (e: RDragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault(); e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    setOsOver(true);
  };
  const onOsDragLeave = (e: RDragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes('Files')) setOsOver(false);
  };
  const onOsDrop = (e: RDragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault(); e.stopPropagation();
    setOsOver(false);
    const row = (e.target as HTMLElement).closest?.('[data-workbench-u-node]');
    const dir = dropDirOfRowId(row?.getAttribute('data-workbench-u-node') ?? null);
    const files = Array.from(e.dataTransfer.files) as File[];
    if (files.length === 0) return;
    void (async () => {
      const outcome = await copyOsFilesIntoProject(dir, files, makeDropWriter(bridgeCreateFile, bridgeWriteTextFile, bridgeChildrenOf));
      const line = copyOutcomeLine(outcome, dir === '' ? t('工程根') : dir);
      if (line) flash(line);
      if (outcome.copied.length > 0) { onFsChanged?.(); invalidateDirs([dir]); }
    })();
  };
  /** 行右键：未选中的行先认选（VS Code 同款——右键即选中），多选集快照进菜单信封；stopPropagation
   *  挡掉容器的空白右键（Tree onContextMenu）——行菜单与空白菜单两枪分家。 */
  const rowContext = (e: RMouseEvent<HTMLDivElement>, node: NodeApi<UnifiedNode>) => {
    if (!node.isSelected && !node.data.note) treeApi.current?.select(node.id);
    setOpReq({
      kind: 'u',
      nodeId: node.data.id,
      x: e.clientX,
      y: e.clientY,
      selection: [...(treeApi.current?.selectedIds ?? [])],
    });
  };
  /** 空白右键（容器兜底——行右键已 stopPropagation）：nodeId null＝空白/节根菜单。 */
  const blankContext = (e: RMouseEvent) => {
    e.preventDefault();
    setOpReq({ kind: 'u', nodeId: null, x: e.clientX, y: e.clientY, selection: [...(treeApi.current?.selectedIds ?? [])] });
  };
  /** 诚实注伪行：不可选/不可拖（BoolFunc<T>＝按 data 判——arborist isSelectable/isDraggable 的禁用口）。 */
  const noteGuard = useCallback((d: UnifiedNode) => !!d.note, []);
  /** R421：落点守卫（disableDrop 签名与 disableSelect/disableDrag 不同——吃 {parentNode,dragNodes,index}
   *  信封）：截断注伪行⛔ 当落点（onMove 拿 note: id 截目录路径的旧洞，从源头堵死）。
   *  审查 P1：dragNodes 空＝这拖发自**别颗树**（DndProvider 上提根后三树共用 manager——src/doc 树/
   *  编辑区起拖拖到本树）。本树的 onMove 只认自家 dragIds，外来落＝松手什么都没干成却白发一发
   *  bridgeChildrenOf 预检 RPC＋无谓 invalidateDirs，且 arborist drop() 尾无条件 open(parentId)＝
   *  目标文件夹莫名其妙展开——⛔ 给可落假脸，直接拒（not-allowed 光标由 arborist 画）。 */
  const dropGuard = useCallback((a: { parentNode: NodeApi<UnifiedNode>; dragNodes: NodeApi<UnifiedNode>[] }) => {
    if (a.dragNodes.length === 0) return true;
    return !!a.parentNode.data.note;
  }, []);
  /** 行渲染（R368 的 .ide-node 形＋本刀增量：截断注伪行/落点高亮/图标分流/aria-selected 多选底色）。 */
  const renderRow = (p: { node: NodeApi<UnifiedNode>; style: CSSProperties; dragHandle?: (el: HTMLDivElement | null) => void }) => {
    const n = p.node;
    const cls = 'ide-node' + (n.data.note ? ' ide-node-note' : '') + (n.willReceiveDrop ? ' ide-node-drop' : '');
    return (
      <div className={cls} style={p.style} ref={p.dragHandle} data-workbench-u-node={n.data.id}
        onDoubleClick={() => onRowDoubleClick(n)}   // B32：双击转正（预览格 → 正式格）
        onDragStart={() => {
          // 被拖集＝arborist dragIds 同式（选中＝全选集、未选中＝仅本颗）——nodrop 视觉的判据源。
          const ids = n.isSelected ? [...(treeApi.current?.selectedIds ?? [])] : [n.data.id];
          draggingRels.current = ids.map(relOfUnifiedId).filter((r): r is string => r !== null);
          // A③：树叶 rel 进共享态（IdeShell 编辑区落点读这颗＝拖到编辑区打开；目录/注伪行⛔ 进）。
          setDraggingLeaves(ids.filter((id) => id.startsWith('u:')).map(relOfUnifiedLeaf));
        }}
        onDragEnd={() => { draggingRels.current = null; clearNodrop(); clearDraggingLeaves(); }}
        onContextMenu={(e: RMouseEvent<HTMLDivElement>) => {
          e.preventDefault();
          e.stopPropagation();
          // 诚实注伪行没有文件操作（对「只列出前 n 项」那句话做重命名＝荒谬）——只吃浏览器菜单。
          if (!n.data.note) rowContext(e, n);
        }}
        onKeyDown={(e) => {
          // 4-③ 第二批：键盘开右键菜单（Shift+F10／ContextMenu 键——同一张菜单，坐标取行内中点；
          // 与 IdeShell 旧两节的判据同族）。注伪行照旧没操作。
          if (n.data.note) return;
          // R666g（F3 键盘哑）：行动作键接真——F2＝重命名、Delete＝删除、Mod+C/X/V＝复制/剪切/粘贴
          //（VS Code 行语义）。动作本体一律回 ExplorerOps.runDirect（与右键菜单同一族函数——⛔ 在树这头
          // 另写一套账，两册必漂）；Alt/Shift 组合让位（Shift+F10 归开菜单、Alt 系归窗键）。
          const mod = e.ctrlKey || e.metaKey;
          const rowOp: '' | 'rename' | 'delete' | 'copy' | 'cut' | 'paste' =
            e.key === 'F2' && !mod && !e.altKey && !e.shiftKey ? 'rename'
              : e.key === 'Delete' && !mod && !e.altKey && !e.shiftKey ? 'delete'
                : mod && !e.altKey && !e.shiftKey && (e.key === 'c' || e.key === 'C') ? 'copy'
                  : mod && !e.altKey && !e.shiftKey && (e.key === 'x' || e.key === 'X') ? 'cut'
                    : mod && !e.altKey && !e.shiftKey && (e.key === 'v' || e.key === 'V') ? 'paste'
                      : '';
          if (rowOp) {
            e.preventDefault();
            e.stopPropagation();
            if (!n.isSelected) treeApi.current?.select(n.id);
            setOpReq({ kind: 'u', nodeId: n.data.id, direct: rowOp, selection: [...(treeApi.current?.selectedIds ?? [n.data.id])] });
            return;
          }
          if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
          e.preventDefault();
          e.stopPropagation();
          if (!n.isSelected) treeApi.current?.select(n.id);
          const r = e.currentTarget.getBoundingClientRect();
          setOpReq({ kind: 'u', nodeId: n.data.id, x: r.left + 24, y: r.top + Math.min(r.height / 2, 12), selection: [...(treeApi.current?.selectedIds ?? [])] });
        }}>
        {/* R466⑦：缩进引导线（VS Code explorer 的 indent guides——每层一条 1px 竖线，画在该层
            16px 带的中央 left=16*i+8〔i=0..level-1，即 16i−8 对 1..level〕；几何/配色住 ide.css
            .ide-indent-guide。引导线只随行渲染——虚拟化树天然只画可见行，零额外账）。 */}
        {Array.from({ length: n.level }, (_, i) => (
          <span key={i} className="ide-indent-guide" style={{ left: 16 * i + 8 }} aria-hidden="true" />
        ))}
        {n.data.note
          ? <span className="codicon codicon-info" aria-hidden="true" />
          : n.isLeaf
            ? <>
              {/* R466⑦：叶行折角列**占位**（隐藏 chevron——VS Code 同款：文件行的折角列空着但占位，
                  文件图标才与文件夹图标同列；旧形叶行不占位＝文件图标顶进父行折角位置＝层级歪）。 */}
              <span className="ide-chevron ide-chevron-leaf" aria-hidden="true" />
              <span className={'codicon ' + iconOf(n.id.slice(2))} aria-hidden="true" />
            </>
            : <>
              <span className={'ide-chevron' + (n.isOpen ? ' ide-chevron-open' : '')} aria-hidden="true"><span className="codicon codicon-chevron-right" aria-hidden="true" /></span>
              <span className="codicon codicon-folder" aria-hidden="true" />
            </>}
        <span className="ide-node-name" title={n.data.note ? t('此目录的清单被截断——只列出前 {n} 项。', { n: n.data.noteCount ?? 0 }) : n.data.name}>
          {n.data.note ? t('此目录的清单被截断——只列出前 {n} 项。', { n: n.data.noteCount ?? 0 }) : n.data.name}
        </span>
        {/* U2/F11（用户点名「应该对未绑定完配置的文件高亮警告」）：可绑域文件行尾徽标——
            硬未绑（实例连同名部件都没有）＝警告色红徽标；仅同名兜底未录入＝黄徽标。
            读数主人＝bindingWatch（树/面板/画布同一本账——⛔ 这里再判一遍）。 */}
        {(() => {
          if (!n.isLeaf || n.data.note) return null;
          const st = bindingWatch.statusOf(n.id.slice(2));
          if (!st || (!st.hard && !st.auto)) return null;
          return (
            <span className={'ide-bind-badge ' + (st.hard ? 'ide-bind-hard' : 'ide-bind-auto')}
              data-vv-bindwarn={st.hard ? 'hard' : 'auto'}
              title={st.hard
                ? t('{n} 个实例未绑定部件——右键「部件绑定…」补齐', { n: st.hard })
                : t('{n} 个实例靠同名兜底、未录入配置——右键「写全绑定配置」可一次落齐', { n: st.auto })}>
              <span className="codicon codicon-warning" aria-hidden="true" />
            </span>
          );
        })()}
      </div>
    );
  };
  return (
    <section className="ide-side-section" data-workbench-section={sectionId ?? 'u'}>
      {/* 节头（pane actions 形同款）：标题区＝折叠钮（主人 secOpen.u 在 IdeShell——「折叠全部」
          三节同收放），右侧动作钮＝新建×2（direct 枪）＋刷新（清缓存重取根——懒树的刷新钮）；
          头右键＝空白/节根菜单（新建×2/粘贴/刷新）。 */}
      <div className="ide-sec-head" onContextMenu={blankContext}>
        <button type="button" className="ide-sec-head-toggle" onClick={onToggleOpen} aria-expanded={open}
          title={sectionName ?? t('资源管理器')}
          aria-controls={open ? `vv-sec-body-${sectionId ?? 'u'}` : undefined}>
          <span className={'ide-chevron' + (open ? ' ide-chevron-open' : '')} aria-hidden="true"><span className="codicon codicon-chevron-right" aria-hidden="true" /></span>
          <span className="ide-sec-name">{sectionName ?? t('资源管理器')}</span>
          {/* 计数＝根层列出数（懒树无全仓 total——真话说的是「根层此刻列出的」，截断由 note 行说破）。 */}
          <span className="ide-sec-count">{rootCount}</span>
        </button>
        <button type="button" className="ide-sec-act" data-workbench-op-new-file title={sectionId === 'doc' ? t('新建文档') : t('新建文件')}
          aria-label={sectionId === 'doc' ? t('新建文档') : t('新建文件')}
          onClick={() => setOpReq({ kind: 'u', nodeId: null, direct: 'new-file' })}><span className="codicon codicon-new-file" aria-hidden="true" /></button>
        <button type="button" className="ide-sec-act" data-workbench-op-new-folder title={t('新建文件夹')} aria-label={t('新建文件夹')}
          onClick={() => setOpReq({ kind: 'u', nodeId: null, direct: 'new-folder' })}><span className="codicon codicon-new-folder" aria-hidden="true" /></button>
        <button type="button" className="ide-sec-act" data-workbench-u-refresh title={t('刷新')} aria-label={t('刷新')}
          onClick={() => setRefreshTick((n) => n + 1)}><span className="codicon codicon-refresh" aria-hidden="true" /></button>
        {onCollapseAll && (
          <button type="button" className="ide-sec-act" data-workbench-collapse-all title={t('全部折叠')} aria-label={t('全部折叠')}
            onClick={onCollapseAll}><span className="codicon codicon-collapse-all" aria-hidden="true" /></button>
        )}
      </div>
      {open && (
        <div className={osOver ? 'ide-sec-body ide-sec-osdrop' : 'ide-sec-body'} ref={box.ref}
          id={`vv-sec-body-${sectionId ?? 'u'}`}
          onDragOver={onOsDragOver} onDragLeave={onOsDragLeave} onDrop={onOsDrop}
          onDragOverCapture={(e: RDragEvent<HTMLDivElement>) => {
            // 修饰键记账（onMove 读最后一发）＋非法目标禁止光标（拖目录进自己/自己子树、拖进截断注
            // 伪行——arborist canDrop/disableDrop 已⛔ 落，这颗是 hover 期的视觉诚实：⛔ 高亮着可落、
            // 落下去报错）。判据只咬目录行与注行：文件行作落点＝按 index 落进其父目录，合法。
            dragMod.current = { ctrl: e.ctrlKey, shift: e.shiftKey };
            const row = (e.target as HTMLElement).closest?.('[data-workbench-u-node]') as HTMLElement | null;
            if (!row || row === nodropRow.current) return;
            clearNodrop();
            const id = row.getAttribute('data-workbench-u-node') ?? '';
            const dragged = draggingRels.current;
            const invalid = id.startsWith('note:')
              || (id.startsWith('dir:u:') && !!dragged?.some((d) => isDescendantTarget(d, relOfUnifiedDir(id))));
            if (invalid) { row.classList.add('ide-node-nodrop'); nodropRow.current = row; }
          }}
          onDragEndCapture={() => { draggingRels.current = null; dragMod.current = null; clearNodrop(); clearDraggingLeaves(); }}>
          {/* key=treeEpoch：「折叠全部」remount 重放全收（缓存不动，重开已载目录不再拉——见 treeEpoch 注）；
              openByDefault **恒 false**＝目录缺省全收（VS Code explorer 同款）。⚠ 侧栏「展开全部」
              （treeOpen=true 时 src/doc 两节 openByDefault 跟开）在统一树**不跟**——跟随＝逐层 fetchDir
              灌满 node_modules（懒是硬要求）；统一树的「展开」永远是用户点开一层拉一层。
              onMove＝拖拽收口；noteGuard 把截断注伪行排除在多选/拖拽之外（disableDrop 同判——注行
              当落点＝onMove 拿 note: id 截目录路径的旧洞，R421 一并堵上）。 */}
          {/* R966：rowHeight 是虚拟化的行距，必须与 `.ide-node` 的 24px 同步——
              22px 行高＋零行距会让整行单击目标低于 24px。 */}
          <Tree key={treeEpoch} ref={treeApi} data={treeData} width={box.size[0]} height={box.size[1]}
            dndManager={dndManager}
            rowHeight={24} indent={16} openByDefault={false} initialOpenState={initialOpenState}
            onActivate={onActivate} onToggle={onToggle} onMove={onMove}
            disableSelect={noteGuard} disableDrag={noteGuard} disableDrop={dropGuard}
            onContextMenu={blankContext}
            aria-label={t('资源管理器')}>
            {renderRow}
          </Tree>
        </div>
      )}
      {err && <IdeError error={err} context="explorer" compact data-workbench-u-error="" />}
      {/* 本节的文件操作组装器（kind 'u'：右键/空白菜单、新建/重命名/删除/复制剪切粘贴/部件角色——
          组装/发枪/错误脸都住 ExplorerOps，本组件只递触发信封与失效链——R369「主人持触发」分工）。
          onChanged 递目录提示（undefined＝无需失效——role 切换不动盘面清单）。
          （中③/低④）：section 按 sectionId 下钻（src/doc 之外的节＝缺席）——新建缺省名
          口径与 doc 节「新建文档」分流吃它（rels/truncated 死 props 已随 ExplorerOps 低③ 清账停传）。 */}
      <ExplorerOps kind="u" req={opReq} onRequestDone={() => setOpReq(null)} onChanged={(dirs) => { if (dirs) onFsChanged?.(); invalidateDirs(dirs ?? []); }}
        projectRoot={projectRoot} section={sectionId === 'src' || sectionId === 'doc' ? sectionId : undefined} onSourceRenamed={onSourceRenamed} beforeSourceRename={beforeSourceRename} />
    </section>
  );
}
