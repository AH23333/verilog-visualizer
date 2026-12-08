// .djs 电路文档编辑器（doc.html 入口，custom editor 宿主）。
//
// 线协议（extension/src/customEditors.ts）：
//  · 宿主 → webview：`{vvh:'doc', op:'init', docName, content, siblings, revision}` 开局一次，
//    `{vvh:'doc', op:'revert', docName?, content, siblings?, revision}` 磁盘内容被外部改写时重推；
//  · webview → 宿主：`{vvh:'doc', op:'edit', docName, baseRevision, content}`——content 是**全量序列化串**，
//    SandboxCanvas commit 一到**立即**推（X18·20 号档：debounce 已摘——见 handleCommit 注）。
// siblings = 工作区里同目录（全仓）其它 .djs 文档，是部件解析的唯一真源
// （gateSystem.setPartFileSource 顶替 localStorage 里的 sandboxStore 旧档）。
import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../i18n';   // S2-7：载入态文案上屏
import { errorText } from '../app/errorText';
import { showPick } from '../app/quickInput/quickInputService';
import SandboxCanvas from '../components/SandboxCanvas';
import { useVscodeTheme } from '../hooks/useVscodeTheme';
import { setPartFileSource, clearAutoHits, setBindingPolicy } from '../lib/gateSystem';
import { getHost } from '../lib/host/host';
import { getVsCodeApiOrNull } from '../lib/host/vscodeHost';
import { bridgeOpenDoc, isDesktopShell, openParam } from '../lib/host/desktop';
import HomeLink from '../components/HomeLink';
import SnapshotEntry from '../components/SnapshotEntry';   // R289／#191 回退网消费端那张脸（R297 起两块画布挂同一颗）
import { useSnapshots } from '../hooks/useSnapshots';            // R297／#195 后半：列版／退回那套状态的**唯一主人**（编译画布是第二张脸）
import { useTransientNote } from '../hooks/useTransientNote';   // R424 批次①：行内 transient 唯一实现
import SettingsDock from '../canvas/SettingsDock';   // R200／#120 前半：只读设置脸——文档画布与编译画布挂**同一颗**（⛔ 两处各写一遍）
import { settingsStore } from '../store/settingsStore';
// R465／#202：makePartSource／Sibling 整体搬进 `src/lib/docPartSource.ts`（编译画布的部件源挂载
// 与 ⑯ 单测要吃**同一颗**映射——组件文件携 SandboxCanvas/jointjs 全家 import 不动，⛔ 两处各抄一份）。
import { makePartSource, type Sibling } from '../lib/docPartSource';

interface DocPayload { name: string; content: string; initialBindings?: Record<string, string>; revertAt?: number; revision: number }

/**
 * R466（用户验收⑥）：embedded＝壳内面板挂载（IdeShell DocPanel 递）——DocApp 自带的设置浮钮
 * （SettingsDock）是独立文档页（doc.html 那扇）的脸；进壳后设置走顶部菜单（文件▸设置 Mod+,）
 * 与活动栏齿轮菜单——⛔ 浮钮回潮。独立页不传＝两脸照旧（r195 活闸的 doc 页 marker 两不误）。
 */
export default function DocApp({
  embedded = false,
  paneActive,
  onDirtyChange,
  onSaveReady,
}: {
  embedded?: boolean;
  paneActive?: boolean;
  /** UI-PENDING-61-2：壳内文档格把它投影到 tab 标题 `● `，并登记给关闭守卫。 */
  onDirtyChange?: (dirty: boolean) => void;
  /** 交回“把最新正文交给宿主并等 saved 回执”的保存腿；null＝当前无从保存。 */
  onSaveReady?: (save: (() => Promise<boolean>) | null) => void;
} = {}) {
  // R161 桌面壳自取道：custom editor 的 init 由宿主推；桌面壳没有宿主推，
  // home 的 ?open= 交接口在此兑现——带参就 rpc('openDoc')，Rust 读盘后以同款 init 信封回装（vscode 壳 URL ⛔ 带这参，零互扰）。
  const theme = useVscodeTheme();
  const [doc, setDoc] = useState<DocPayload | null>(null);
  // R167a：宿主拒了这一发 openDoc 也要有句话。上一版 `.catch(() => {})` 把它咽掉 ⇒
  // 用户从首页点了颗卡进来，屏幕上永远写着"正在载入电路文档…"（点了没反应那一族）。
  const [openErr, setOpenErr] = useState<string | null>(null);
  // R169：宿主写盘失败时回的那句 `revert`（`reason:'writeFailed'`）也得有一句话。
  // 只回内容⛔ 说明＝用户视角是"我画的东西自己消失了"，而且画布会把它当成自己改的（桌面壳没有 Problems 面板可去）。
  const [saveErr, setSaveErr] = useState<string | null>(null);
  // R200／#140：**策略拒**与**写失败**⛔ 共用一张脸——那一支会盖回磁盘真值（"你改的没保住"），
  // 这一支根本没动盘（画布上还是用户画的那版）。混着说＝把"这条线关着"播报成"程序弄丢了你的工作"。
  const [saveRefused, setSaveRefused] = useState<string | null>(null);
  // R273／#188：「写全配置」**落盘失败**第三张脸——⛔ 是 `saveErr`（那张说"画布已回到磁盘那一版、你改的没保住"，
  // 而这里盘⛔ 动过、画布上那份还在），也⛔ 是 `saveRefused`（那张说"这条线被工程关了"）。三张脸各说各的事。
  const [bindFail, setBindFail] = useState<string | null>(null);
  // R299／#192：绑定**写成了**也要说得出落点（契约 `host.setDocBindings` 的 returns 明说那颗＝那张表的根相对名，
  // 而画布此前整颗丢掉＝放了⛔ 有人读的键）。这条是中性提示、自己退（红条那句⛔ 自动消失，因为它记的是损失）。
  const { note: bindNote, flashNote } = useTransientNote();   // R424 批次①：手搓 ×5 收编进唯一实现
  useEffect(() => {
    const p = openParam();
    if (!p || getVsCodeApiOrNull() == null) return;
    let dead = false;
    const t = setTimeout(() => {
      if (!dead) bridgeOpenDoc(p).catch((e) => { if (!dead) setOpenErr(errorText(e, 180)); });
    }, 400);   // 400ms 让真宿主 init 先位（VS Code 场景双保险）
    return () => { dead = true; clearTimeout(t); };
  }, []);
  // 会话内「celltype → 部件文件名」绑定（SandboxCanvas doc 模式「部件绑定」对话框
  // 确认后经 doc.onBind 逐条交来；init 时从宿主 .verilogviz.json bindings 段载入）。
  // Map 实例全会话稳定，makePartSource 闭包直读。B3：落盘持久化经 setDocBindings。
  const bindMapRef = useRef<Map<string, string>>(new Map());
  // R137：bindingsChanged 重灌时需要部件源的另一半——siblings 也留一份镜像
  const siblingsRef = useRef<Sibling[]>([]);
  // R618／#37（2026-11-29 用户拍板）：活动档正文镜像——宿主 siblings_of 排除本档（protocol.rs:804），
  // 回边指 active 时它是活动档名的唯一内容来源；拼法腿见 docPartSource.ts。init/revert 落值，push 支只消费。
  const activeRef = useRef<Sibling | null>(null);
  // R160（问题S）：部件源换代计数——宿主推 siblings 后踢 SandboxCanvas 重取 gates 清单
  const [gatesEpoch, setGatesEpoch] = useState(0);
  const handleBind = useCallback((celltype: string, partName: string) => {
    bindMapRef.current.set(celltype, partName);
    // 落盘持久化：fire-and-forget；宿主按文档目录写 .verilogviz.json（watcher 会广播回来）
    // R158（协议 §5 v0.4）：只交**这一条**改动（⛔ 整张折叠 map——那会把祖先表的全局裸键
    //   原样拍进本档目录层，v0.4 的 setDocBindings 虽会折成本档前缀键，但一次放置抄全表＝噪音）。
    const name = docNameRef.current;
    if (!name) {
      // R299／#192：这一支此前⛔ 出声——这条绑定进了会话那张 map（这一回画布照用），而盘上⛔ 有那颗表可写：
      // 重开这份文档就丢。宿主写失败那一支 R274 已经接上脸，"根本没尝试写"这一支是同一族里更轻的错，
      // 用户读到的差别＝「我知道我没保存」⇄「程序没告诉我没保存」（后者才是本项目登记的那一族）。
      setBindFail(t('这条绑定只在眼前这一回有效：这份文档还没落到盘上，没有绑定表可写——重开就会丢。'));
      return;
    }
    // R274／#189：这颗落盘的失败此前只活在 `console.warn` 里——`hostFire` 是"尽力而为"的形状（回包没人接），
    // 而 R272 已让宿主把"绑定表写不下去"交进带码信封＝话说得出口，画布却⛔ 听。改吃同一张红条（同一种下落：
    // "这条绑定没写成"），warn 前缀原样留着（`host.ts` 文件头写明那些 'Failed to …' 句子是有人在读的）。
    void getHost()
      .then((h) => h.setDocBindings(name, { [celltype]: partName }))
      .then((table) => {
        // R299／#192：宿主交回的是**写进了哪张表**（根相对名，两壳同一口径）。绑定表长在文档所在那一层，
        // 用户想去看／想手编，屏幕上只有这一处说得出它去哪颗档——⛔ 把这句留给日志。
        flashNote(t('这条绑定写进了：{table}', { table }));
      })
      .catch((err) => {
        console.warn('Failed to save doc bindings', err);
        setBindFail(t('这条绑定没写成：画布现在还在用它，但盘上没落——重新打开这份文档就会丢。原因：{msg}', { msg: errorText(err, 200) }));
      });
  }, [flashNote]);
  // doc 名字的镜像（handleBind 落盘要用；⛔ 进 useCallback 依赖）
  const docNameRef = useRef<string>('');
  // 宿主正文版本同步先于 setDoc：同一拍到来的 commit 必须拿到新版本，⛔ 等 React 重渲染。
  const docRevisionRef = useRef<number>(0);
  // UI-PENDING-61-1/61-2：本地脏态与保存回执。画布 commit 即推宿主，但“推了”不等于“落盘了”；
  // 只有宿主回 saved（同一 revision＋同一字节数）才清脏。关闭夺冠/换档/外部改写都认这一份。
  const dirtyRef = useRef(false);
  const [, setDirtyState] = useState(false);
  const lastCommittedRef = useRef<string>('');
  const lastCommittedBytesRef = useRef(0);
  const pendingSaveRef = useRef<{
    bytes: number;
    revision: number;
    timer: number;
    resolve: (ok: boolean) => void;
  } | null>(null);
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;
  const setDirty = useCallback((next: boolean) => {
    dirtyRef.current = next;
    setDirtyState((cur) => (cur === next ? cur : next));
    onDirtyChangeRef.current?.(next);
  }, []);
  const finishSave = useCallback((ok: boolean) => {
    const p = pendingSaveRef.current;
    if (!p) return;
    pendingSaveRef.current = null;
    window.clearTimeout(p.timer);
    p.resolve(ok);
  }, []);
  // 外部改写与本地脏态撞车时只摆一张框；框在时后续磁盘版只更新“待决磁盘版”，⛔ 叠罗汉。
  const externalConflictRef = useRef(false);
  const pendingDiskRef = useRef<{ content: string; revision: number; reason: string } | null>(null);

  // acquireVsCodeApi 一个会话只准调一次：全画布**唯一出口**在 vscodeHost（真宿主实锤：第二次 acquire
  //   抛 "already been acquired"，修前这里与 host 层各拿各的＝doc 协议消息全哑火）——⛔ 再 window.acquireVsCodeApi()。
  const bridge = useCallback((): any => getVsCodeApiOrNull(), []);
  // R146 绑定完整性：提示条「写全配置」＝把画布实解的 autoHits 真相交宿主落表；
  // 宿主回推 bindingsWritten 后清账（auto hits 归零＝条自动消失，⛔ remount 吞编辑）。
  const handleFixBindings = useCallback((hits: Array<{ ctx: string; name: string; file: string }>) => {
    try { bridge()?.postMessage({ vvh: 'doc', op: 'completeBindings', docName: docNameRef.current, hits }); }
    catch (e) { console.warn('doc completeBindings 推送失败', e); }
  }, [bridge]);

  // ── R289／#191 回退网的消费端（那张「上一版」脸）─────────────────────────────
  // 为什么现在才出场：R278/R280 把写前快照网罩上了、R284 让回包说出"留了第几版"，可那些句子答的是
  // 「程序知道」而⛔「用户用得着」——误覆盖之后人要的是颗按钮。
  // ⚠ 退回后为什么可以直接重装载：doc 模式的编辑本就是 commit 即落盘（上面那颗 handleCommit），
  //   所以这里⛔ 存在"还没保存的东西会被吞"——真有的话它已经在盘上，而它自己也会先留成一版。
  // R297：列版／退回这套状态搬进 `useSnapshots`——编译画布是第二张需要它的脸，同一件事⛔ 再写一份。
  // 这一页只交三样：那句"还没落到盘上"的实话、退前先掐掉的东西、退完干什么。
  const docPath = useCallback(() => docNameRef.current, []);
  const snap = useSnapshots(docPath, {
    notOnDisk: t('这份文档还没落到盘上，因此没有上一版可退。'),
    // 交宿主重推一份 init＝画布现读盘上那一份（⛔ 在页面里假装已经把正文换好了）
    onRestored: () => bridgeOpenDoc(docNameRef.current),
  });

  // SandboxCanvas commit → 立即 edit 推送（content = 全量序列化串）。
  // X18（20 号档·2026-11-20）：自动保存 debounce 整颗摘除——修前「画完到落盘」之间有一扇
  //   亚秒窗：窗内 Ctrl+S／热退出 backup／窗内关页（卸载 clearTimeout 丢那一笔）三张脸
  //   都读不到最后一笔（vscode 判 clean 静默关页＝丢笔画）。微软 custom-editor 正典
  //   （custom-editor-sample）＝commit 即推；推送是 postMessage 消息级开销，
  //   粒度本就是撤销栈变更级（⛔ mousemove 级），debounce 的省不抵丢笔的险。
  const handleCommit = useCallback((json: string) => {
    lastCommittedRef.current = json;
    lastCommittedBytesRef.current = new TextEncoder().encode(json).length;
    setDirty(true);
    try { bridge()?.postMessage({ vvh: 'doc', op: 'edit', docName: docNameRef.current, baseRevision: docRevisionRef.current, content: json }); }
    catch (e) { console.warn('doc edit 推送失败', e); }
  }, [bridge, setDirty]);
  /** 把当前最新正文再交一次宿主，等 saved 回执。closeGuard 的“保存并关闭”与换档前保存走这里。 */
  const saveChainRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const saveNow = useCallback((): Promise<boolean> => {
    const run = async (): Promise<boolean> => {
      if (!dirtyRef.current) return true;
      const name = docNameRef.current;
      if (!name) return false;
      if (pendingSaveRef.current) return false;
      const json = lastCommittedRef.current;
      const bytes = lastCommittedBytesRef.current;
      const revision = docRevisionRef.current;
      try {
        // 桌面壳：edit 即自动落盘（Rust 写后回 saved）。
        // 扩展壳：edit 只标脏（VS Code 的 Ctrl+S 契约）；关闭守卫要的「保存并关闭」必须走
        // doc:save 让 Extension Host 当场写盘并回 saved——否则 5s 等不到回执，关闭永远失败。
        bridge()?.postMessage({
          vvh: 'doc', op: isDesktopShell() ? 'edit' : 'save',
          docName: name, baseRevision: revision, content: json,
        });
      } catch (e) {
        console.warn('doc edit 推送失败', e);
        return false;
      }
      return await new Promise<boolean>((resolve) => {
        const timer = window.setTimeout(() => finishSave(false), 5000);
        pendingSaveRef.current = { bytes, revision, timer, resolve };
      });
    };
    const next = saveChainRef.current.then(run);
    saveChainRef.current = next.catch(() => false);
    return next;
  }, [bridge, finishSave]);
  useEffect(() => {
    onSaveReady?.(saveNow);
    return () => onSaveReady?.(null);
  }, [onSaveReady, saveNow]);
  /** 用宿主交来的磁盘正文整装画布（init / 用户确认载入磁盘 / 普通 revert 共用）。 */
  const applyDocDisk = useCallback((d: {
    op: string; docName?: string; content?: string; revision?: number;
  }, siblings: Sibling[]) => {
    const docName = d.docName || 'circuit.djs';
    const revision = typeof d.revision === 'number' ? d.revision : 0;
    docNameRef.current = docName;
    docRevisionRef.current = revision;
    activeRef.current = { name: docName, content: d.content ?? '' };
    setPartFileSource(makePartSource(siblings, bindMapRef.current, activeRef.current));
    setDirty(false);
    finishSave(false);
    setDoc((cur) => ({
      name: docName, content: d.content ?? '', revision,
      revertAt: d.op === 'revert' ? (cur?.revertAt ?? 0) + 1 : undefined,
    }));
  }, [finishSave, setDirty]);
  /** UI-PENDING-61-1：外部改写撞上本地脏态≠直接盖回。保留本地＝把 revision 抬到磁盘新版，
   *  下次保存/关闭守卫再写；载入磁盘＝用户显式放弃本地。 */
  const resolveDiskConflict = useCallback((d: {
    op: string; docName?: string; content?: string; revision?: number; reason?: string;
  }, siblings: Sibling[]) => {
    const disk = { content: d.content ?? '', revision: typeof d.revision === 'number' ? d.revision : 0 };
    if (externalConflictRef.current) { pendingDiskRef.current = { ...disk, reason: d.reason ?? d.op }; return; }
    externalConflictRef.current = true;
    void (async () => {
      const sel = await showPick({
        title: t('磁盘上的文档已被外部修改'),
        placeHolder: t('要保留本地画布，还是载入磁盘上的版本？'),
        items: [
          { id: 'keep', label: t('保留本地画布'), description: t('不覆盖当前画布；下次保存/关闭时会再确认') },
          { id: 'load', label: t('载入磁盘版本'), description: t('放弃本地未保存改动，显示磁盘上的内容') },
        ],
      });
      externalConflictRef.current = false;
      const choice = sel?.id ?? 'keep';
      // 弹窗期间可能又来了外部改写：pendingDiskRef 存的是最新盘面——载入/抬 revision
      // 都必须用最新那版，⛔ 用第一封 revert 的旧正文把更新的盘面又盖回去。
      const latestDisk = pendingDiskRef.current ?? disk;
      pendingDiskRef.current = null;
      if (choice === 'load') {
        applyDocDisk({ ...d, ...latestDisk }, siblings);
        setSaveRefused(null);
        flashNote(t('已载入磁盘上的版本。'));
        return;
      }
      // 保留本地：revision 必须跟上磁盘新版，否则下一次 commit 仍会被宿主当 staleEdit 拒。
      docRevisionRef.current = latestDisk.revision;
      setDirty(true);
      setSaveRefused(t('磁盘文件已被外部修改；当前画布保留本地版本，尚未覆盖磁盘。关闭前请保存或确认放弃。'));
    })();
  }, [applyDocDisk, flashNote, setDirty]);

  useEffect(() => {
    // X25（2026-10-18 现读，用户可见缺陷）：`doc.html` 是生产包里沙盒画布的**唯一入口**
    //   （`gates.html` ⛔ 在 `vite build` 的 inputs 里，正本 `vite.config.ts:19-25`），
    //   而这一侧过去只取 `cfg.bindings.policy`，从没把整份配置落进 `settingsStore`
    //   ⇒ 用户在 VS Code 设置里改的 `verilogViz.sandbox.*`（网格吸附／走线样式／默认位宽／
    //     自动起仿／仿真速度／常量折叠）在 `.djs` 编辑器里**整块失效**，编译侧那半却照用（R150 路标③ 只落了一半）。
    //   现场证据＝把 autoStartSim 关掉后画布仍自己跑起来（`tests/qc-paused.cjs` 的 [1b]/[2] 抓到）。
    //   现在与编译侧同一形状：拉一次落一次店（`CanvasApp.tsx:95-104` 那份）。
    const pullConfig = () => getHost().then((h) => h.getConfig()).then((cfg) => {
      settingsStore.applyHostConfig(cfg);
      setBindingPolicy(cfg.bindings?.policy);          // R146 strict：与编译侧同语义
    }).catch(() => { /* 无宿主环境（浏览器闸门）＝按默认档 */ });
    const onMessage = (ev: MessageEvent) => {
      const d = ev.data as {
        vvh?: string; op?: string; docName?: string; content?: string; siblings?: Sibling[];
        reason?: string; why?: string; revision?: number; bytes?: number;
      } | undefined;
      if (!d) return;
      if (d.vvh === 'doc') {
        // R160（问题S）：宿主 .djs 增删改后推最新部件源——重挂源并踢画布重取 gates 清单
        if (d.op === 'siblings') {
          const siblings = Array.isArray(d.siblings) ? d.siblings : [];
          siblingsRef.current = siblings;
          setPartFileSource(makePartSource(siblings, bindMapRef.current, activeRef.current));
          setGatesEpoch((n) => n + 1);
          return;
        }
        // R200／#140：这条线被工程关掉（`.vv/api.json` 的 `surfacesGlobal.doc`）＝**策略拒**，宿主⛔ 动盘。
        // 位置在 init/revert 那颗块**之外**：策略拒⛔ 带 `content`，走那一支会被当成一次文档装载。
        // 话由前端说：宿主只交 `reason`＋一句机器话（把整句中文拼在宿主里＝#143 那一族，切语言也不翻译）。
        if (d.op === 'editRefused') {
          finishSave(false);
          setDirty(true);
          setSaveRefused(d.reason === 'surfaceDenied'
            ? t('这份工程关掉了文档通道（`.vv/api.json` 里的 `surfacesGlobal.doc`）——这一版没能写进文件，你画的还在画布上。')
            : t('这次保存被宿主拒了：') + String(d.why || d.reason || ''));
          return;
        }
        if (d.op === 'saved') {
          // UI-PENDING-61-1/61-2：只有当前画布这一版真落了盘才清脏。
          // ⚠ 旧形「pending 匹配就清」会在保存途中又画一笔时被旧回执清掉脏标——
          //   关闭守卫随后拿“干净”放行，最后一笔丢。判据必须以**当前字节数**为准：
          //   · 回执字节＝当前画布 → 这一版已落盘（pending 也一并成功收口）；
          //   · 回执字节＝pending 但≠当前 → 旧版落盘，保留脏标，pending 交 false；
          //   · 无 pending 且字节≠当前 → 迟到旧回执，什么都不动。
          if (d.docName && d.docName !== docNameRef.current) return;
          const bytes = typeof d.bytes === 'number' ? d.bytes : null;
          const revision = typeof d.revision === 'number' ? d.revision : null;
          const currentBytes = lastCommittedBytesRef.current;
          const p = pendingSaveRef.current;
          const matchesCurrent = bytes !== null && bytes === currentBytes;
          if (matchesCurrent) {
            if (revision !== null) docRevisionRef.current = revision;
            setDirty(false);
            finishSave(true);
            return;
          }
          if (p && bytes !== null && bytes === p.bytes) finishSave(false);
          return;
        }
        if (d.op === 'bindingsWriteFailed') {
          // 话由前端说（#143 那条口径）：宿主只交 `reason`＋那句机器话，整句中文在这儿拼、切语言也翻译。
          setBindFail(t('绑定表没写成：这一版绑定记录没能落盘——你画的还在画布上，那条提示条也不会自己消失。') + ` ${String(d.why || d.reason || '')}`);
          return;
        }
        // W1（21 号档·2026-11-20）：「写全配置」的成功回执。这颗分支此前落在整个 vvh==='doc' 块
        // return 之后＝死代码（clearAutoHits 全仓唯一调用点永不可达）——宿主写表成功、画布提示条
        // 常驻不灭，用户再点（幂等空写）或以为没生效。挪进块内才收得到宿主那颗回执。
        // ⛔ remount 重载画布（会吞未保存的在编辑）——只清 auto 命中账：写进去的记录与画布现用
        // 解析同源（写前实解＝写后记录），⛔ 需要重画；提示条数据源即 autoHits，清账即隐。
        if (d.op === 'bindingsWritten') { clearAutoHits(); return; }
        if (d.op === 'docReadFailed') {
          const why = String(d.why || d.reason || '文件不存在、不可读或不是 UTF-8 文本。');
          if (docNameRef.current) {
            setSaveRefused(t('文档没能读取，画布保留当前内容：') + why);
          } else {
            setOpenErr(errorText(why, 180));
          }
          return;
        }
        if (d.op === 'init' || d.op === 'revert') {
          // 定向 revert 只属于宿主当前文档；异档正文晚到一拍也不能盖掉眼前画布。
          if (d.op === 'revert' && d.docName && d.docName !== docNameRef.current) return;
          // 部件解析源必须在画布装载前挂好（loadCells 解析实例时就要能查到定义）
          const siblings = Array.isArray(d.siblings) ? d.siblings : d.op === 'revert' ? siblingsRef.current : [];
          siblingsRef.current = siblings;
          const docName = d.docName || 'circuit.djs';
          const revision = typeof d.revision === 'number' ? d.revision : 0;
          if (d.op === 'init') { setOpenErr(null); setSaveRefused(null); }
          const reason = String(d.reason || '');
          const conflict = reason === 'externalEdit' || reason === 'staleEdit';
          const writeFailed = reason === 'writeFailed' || reason === 'missingContent';
          // UI-PENDING-61-1：本地脏态在场时，宿主推来的磁盘正文不能静默盖掉画布。
          //  · externalEdit/staleEdit＝用户决定保留本地还是载入磁盘；
          //  · writeFailed/missingContent＝盘没写成，本地必须原样保留（⛔ 用磁盘旧版盖回）。
          if (d.op === 'revert' && dirtyRef.current && (conflict || writeFailed)) {
            finishSave(false);
            if (conflict) {
              resolveDiskConflict({ ...d, op: 'revert' }, siblings);
            } else {
              setSaveRefused(t('这一版没能写进磁盘，盘上仍是旧版；画布保留你刚才的改动。请稍后重试保存。')
                + (d.why ? ` ${d.why}` : ''));
            }
            return;
          }
          applyDocDisk({ op: d.op === 'revert' ? 'revert' : 'init', docName, content: d.content, revision }, siblings);
          // ⚠ 只有"宿主写盘失败后拿磁盘真值盖回来"这一形才说话；用户自己点 Revert 那句不带 reason＝⛔ 报"没存进去"
          if (d.op === 'revert' && reason === 'writeFailed') setSaveErr(d.why || '');
          // #134：宿主拒写一颗没带正文的坏信封，同样会盖回磁盘真值——这一句由前端说
          if (d.op === 'revert' && reason === 'missingContent') setSaveErr(t('这次保存被拒：信封没带正文，盘上那份原样保留。'));
          if (d.op === 'revert' && reason === 'staleEdit') {
            setSaveRefused(t('这一版基于旧内容，没有覆盖磁盘上的新修改；画布已回到当前文件。'));
          }
          // R137：落盘的绑定关系**按本文档的目录链**载入会话表（⛔ await——init 的其余状态先走）
          if (d.op === 'init') {
            getHost().then((h) => h.getAllBindings(docName)).then((saved) => {
              bindMapRef.current.clear();
              for (const [k, v] of Object.entries(saved || {})) bindMapRef.current.set(k, v);
              setPartFileSource(makePartSource(siblings, bindMapRef.current, activeRef.current));   // 表变了，重挂部件源
              setDoc((cur) => (cur && cur.name === docName ? { ...cur, initialBindings: { ...saved } } : cur));
            }).catch((e) => console.warn('Failed to load doc bindings', e));
          }
        }
        return;
      }
      // R137：`.verilogviz.json` 被手改/被别的画布写 ⇒ 宿主 push bindingsChanged ⇒ 重读链并刷新部件源
      if (d.vvh === 'push' && d.op === 'bindingsChanged') {
        const docName = docNameRef.current;
        if (!docName) return;
        getHost().then((h) => h.getAllBindings(docName)).then((saved) => {
          bindMapRef.current.clear();
          for (const [k, v] of Object.entries(saved || {})) bindMapRef.current.set(k, v);
          setPartFileSource(makePartSource(siblingsRef.current, bindMapRef.current, activeRef.current));
          setGatesEpoch((n) => n + 1);   // R160：circuits 名单变了＝role 可能翻面，gates 清单跟着重取
          // M6 收敛：伪 activeFile.partBindings（＝gateSystem.activePartBindings 供给源，
          // SandboxCanvas effect 消费）必须与链同步——此前只刷 map/源，手编后
          // resolvePartRef 的 -1 显式优先与审计 covered 判定吃的还是 init 旧表（过期单例）。
          setDoc((cur) => (cur && cur.name === docName ? { ...cur, initialBindings: { ...saved } } : cur));
        }).catch((e) => console.warn('Failed to reload doc bindings', e));
      }
      // X25：宿主那侧 `verilogViz.sandbox.*` 一改就向**所有** webview 广播 configChanged
      //   （正本 `extension/src/dispatch.ts:93` 那条 sinks 循环，编译面板与文档编辑器同一把）。
      if (d.vvh === 'push' && d.op === 'configChanged') { pullConfig(); }
    };
    window.addEventListener('message', onMessage);
    // 就绪握手：宿主⛔ 在 html 赋值后立刻 postMessage（webview 没装载完时消息会被丢弃，
    // 真机实测＝黑屏画布）——挂载完先发 ready，宿主这才回 init（customEditors.resolveCustomEditor）。
    try { bridge()?.postMessage({ vvh: 'doc', op: 'ready' }); }
    catch { /* 非壳环境（浏览器闸门）：没有 init 可等 */ }
    // R146：strict 绑定策略注入（未录入实例⛔ 同名兜底——与编译侧 closureOf 同语义）；
    // X25：同一次拉取顺手把沙盒设置落店（⛔ 再各拉一份——两份 getConfig 就是两个主人的配置）。
    pullConfig();
    return () => window.removeEventListener('message', onMessage);
  }, [applyDocDisk, bridge, finishSave, resolveDiskConflict, setDirty]);

  if (!doc) {
    return (
      <div style={{
        width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: 'var(--text-muted)', fontSize: 'var(--fs-sm)', background: 'var(--canvas-bg)',
      }}>
        {openErr
          ? <div role="alert" style={{ maxWidth: 460, textAlign: 'center', lineHeight: 1.7 }} data-doc-open-error>
              <div>{t('这份文档没能打开：{msg}', { msg: openErr })}</div>
              <div style={{ marginTop: 8 }}>{t('请确认文件存在、可读，并且是 UTF-8 文本；也可以回首页挑一份。')}</div>
            </div>
          : t('正在载入电路文档…')}
        {/* 载入失败那一支也要出得去：桌面壳只有一扇窗，⛔ 留用户对着"正在载入"重新加载 */}
        <HomeLink />
      </div>
    );
  }

  return (
    <>
      <HomeLink />
      {/* R466（用户验收⑥）：壳内面板摘设置浮钮（embedded）——设置走顶部菜单与活动栏齿轮；独立页照旧。 */}
      {!embedded && <SettingsDock top={56} />}
      {/* R523（22 号档 G14）：三张错误脸从「同位 fixed 互遮（z90/91/92 只有最顶可读可关）」
          改一张纵排容器——并发时逐张可读、逐张可关（16 号档 U13 浮层栈账的局部先手；
          跨面板的 fixed 逃逸归那张大账）。各脸 data- 锚与「知道了」收条原样保留（活闸按锚认脸）。 */}
      {(saveErr || saveRefused || bindFail || (bindNote && !bindFail)) && (
        <div data-doc-error-stack style={{
          position: 'fixed', top: 8, left: 0, right: 0, width: 'fit-content', margin: '0 auto', zIndex: 92,
          display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 6, maxWidth: '86%',
        }}>
      {saveErr && (
        <div data-doc-save-error style={{
          display: 'flex', alignItems: 'center', gap: 10, padding: '6px 12px',
          background: 'var(--danger-muted)', border: '1px solid var(--danger)', borderRadius: 6,
          color: 'var(--danger)', fontSize: 'var(--fs-sm)', lineHeight: 1.5,
        }}>
          <span role="alert">{t('这一版没能写进文件，画布已回到磁盘上的那一份——你刚才改的没保住。')}{saveErr ? ` ${saveErr}` : ''}</span>
          {/* 不自动消失：内容被盖掉这件事必须被看见；给一颗按钮＝就地确认，⛔ 让用户去翻日志或重开应用 */}
          <button type="button" className="plain" style={{ minHeight: 24 }} onClick={() => setSaveErr(null)}>{t('知道了')}</button>
        </div>
      )}
      {/* ：策略拒的那张脸（黄＝"这条线关着"，⛔ 红＝"东西丢了"）。⛔ 自动消失，给一颗就地确认。 */}
      {saveRefused && (
        <div data-doc-refused style={{
          display: 'flex', alignItems: 'center', gap: 10, padding: '6px 12px',
          background: 'rgba(204,167,0,0.14)', border: '1px solid var(--vscode-editorWarning-foreground, #cca700)',
          borderRadius: 6, color: 'var(--vscode-editorWarning-foreground, #cca700)', fontSize: 'var(--fs-sm)', lineHeight: 1.5,
        }}>
          <span role="alert">{saveRefused}</span>
          <button type="button" className="plain" style={{ minHeight: 24 }} onClick={() => setSaveRefused(null)}>{t('知道了')}</button>
        </div>
      )}
      {/* ：绑定表落盘失败那张脸（红＝有东西没写成，但画布⛔ 动、用户改的还在）。
          ⛔ 自动消失，给一颗就地确认——与那颗"盘盖回"的红条分开：那句会谎称"你刚才改的没保住"。 */}
      {bindFail && (
        <div data-doc-bindfail style={{
          display: 'flex', alignItems: 'center', gap: 10, padding: '6px 12px',
          background: 'var(--danger-muted)', border: '1px solid var(--danger)', borderRadius: 6,
          color: 'var(--danger)', fontSize: 'var(--fs-sm)', lineHeight: 1.5,
        }}>
          <span role="alert">{bindFail}</span>
          <button type="button" className="plain" style={{ minHeight: 24 }} data-doc-bindfail-dismiss onClick={() => setBindFail(null)}>{t('知道了')}</button>
        </div>
      )}
      {/* ：那条绑定写进了哪颗档（中性・自己退）。⛔ 与红条同一时刻摆两张：
          红条记的是损失（要留住），这条记的是落点（看过就该让位）——同时出现时留红的那句。
          G14（R523）：搬进纵排容器——⛔ 与错误脸同位 fixed 互遮。 */}
      {bindNote && !bindFail && (
        <div data-doc-bindsaved role="status" aria-live="polite" style={{
          maxWidth: '86%', padding: '6px 12px', borderRadius: 6,
          background: 'var(--bg-elevated)', border: '1px solid var(--border)',
          color: 'var(--text-secondary)', fontSize: 'var(--fs-sm)', lineHeight: 1.5,
        }}>
          <span>{bindNote}</span>
        </div>
      )}
      </div>
      )}
      {/* ：入口常驻在画布角上——网罩了而⛔ 长出按钮＝用户还是只能对着日志猜（这条线欠的就是这一格）。
          ：那颗钮与那张单子搬进 `SnapshotEntry`（编译画布挂同一颗：坐标／选择器⛔ 两处各写一遍＝#153 那一族）。 */}
      <SnapshotEntry docName={docNameRef.current} dock={snap} />
      <SandboxCanvas
        paneActive={paneActive}
      theme={theme}
      gatesEpoch={gatesEpoch}
      doc={{
        name: doc.name, initialJson: doc.content, revertToken: doc.revertAt,
        initialBindings: doc.initialBindings, onCommit: handleCommit, onBind: handleBind,
        onFixBindings: handleFixBindings,
      }}
      />
    </>
  );
}
