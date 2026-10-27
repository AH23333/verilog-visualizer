// .djs 电路文档编辑器（doc.html 入口，custom editor 宿主）。
//
// 线协议（extension/src/customEditors.ts）：
//  · 宿主 → webview：`{vvh:'doc', op:'init', docName, content, siblings}` 开局一次，
//    `{vvh:'doc', op:'revert', content, siblings?}` 磁盘内容被外部改写时重推；
//  · webview → 宿主：`{vvh:'doc', op:'edit', content}`——content 是**全量序列化串**，
//    SandboxCanvas commit（300ms debounce，这里负责）。
// siblings = 工作区里同目录（全仓）其它 .djs 文档，是部件解析的唯一真源
// （gateSystem.setPartFileSource 顶替 localStorage 里的 sandboxStore 旧档）。
import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../i18n';   // S2-7：载入态文案上屏
import SandboxCanvas from '../components/SandboxCanvas';
import { useVscodeTheme } from '../hooks/useVscodeTheme';
import { setPartFileSource, clearAutoHits, setBindingPolicy } from '../lib/gateSystem';
import { getHost } from '../lib/host/host';
import { getVsCodeApiOrNull } from '../lib/host/vscodeHost';
import { bridgeOpenDoc, openParam } from '../lib/host/desktop';
import HomeLink from '../components/HomeLink';
import SnapshotEntry from '../components/SnapshotEntry';   // R289／#191 回退网消费端那张脸（R297 起两块画布挂同一颗）
import { useSnapshots } from '../hooks/useSnapshots';            // R297／#195 后半：列版／退回那套状态的**唯一主人**（编译画布是第二张脸）
import SettingsDock from '../canvas/SettingsDock';   // R200／#120 前半：只读设置脸——文档画布与编译画布挂**同一颗**（⛔ 两处各写一遍）
import { sandboxStore, type SandboxFile } from '../store/sandboxStore';
import { settingsStore } from '../store/settingsStore';

interface DocPayload { name: string; content: string; initialBindings?: Record<string, string>; revertAt?: number }
type Sibling = { name: string; content: string; role?: 'part' | 'circuit' };

/** siblings → 伪 SandboxFile。role 来自宿主（.verilogviz.json 的 parts 名单，
 *  缺省 part——与 doc 模式历史行为一致：兄弟 .djs 优先当部件解析）。
 *  同时并入本会话内新存的自定义部件（sandboxStore part），「保存为部件 → 放置」在
 *  文档模式里也自洽：同名列 siblings 优先（数组序在前，resolvePartRef 稳定取先）。
 *  会话内显式绑定（binds：celltype → 部件文件名，SandboxCanvas 经 doc.onBind 交来）
 *  命中的文件排在整个源列表**最前**——resolvePartRef 对同分候选按数组序稳定排序，
 *  排头即最高优先。绑定关系的落盘持久化留给宿主侧后续（需要宿主把绑定写进文档
 *  附属状态/工作区），这里先保证本会话内解析自洽。 */
function makePartSource(siblings: Sibling[], binds: Map<string, string>) {
  const pseudo = (s: Sibling): SandboxFile =>
    ({ id: s.name, name: s.name, graphJson: s.content, updatedAt: 0, role: s.role === 'circuit' ? 'circuit' as const : 'part' as const });
  return () => {
    const bound: SandboxFile[] = [];
    for (const [, partName] of binds) {
      const sib = siblings.find((s) => s.name === partName);
      if (sib) { bound.push(pseudo(sib)); continue; }
      const sp = sandboxStore.list().find((f) => f.role === 'part' && f.name === partName);
      if (sp) bound.push(sp);
    }
    const rest = [
      ...siblings.map(pseudo),
      ...sandboxStore.list().filter((f) => f.role === 'part'),
    ].filter((f) => !bound.some((b) => b.id === f.id));
    return [...bound, ...rest];
  };
}

export default function DocApp() {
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
  const [bindNote, setBindNote] = useState<string | null>(null);
  const noteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashNote = useCallback((s: string) => {
    if (noteTimerRef.current) clearTimeout(noteTimerRef.current);
    setBindNote(s);
    noteTimerRef.current = setTimeout(() => setBindNote(null), 6000);
  }, []);
  useEffect(() => () => { if (noteTimerRef.current) clearTimeout(noteTimerRef.current); }, []);
  useEffect(() => {
    const p = openParam();
    if (!p || getVsCodeApiOrNull() == null) return;
    let dead = false;
    const t = setTimeout(() => {
      if (!dead) bridgeOpenDoc(p).catch((e) => { if (!dead) setOpenErr(String((e as Error)?.message || e).slice(0, 180)); });
    }, 400);   // 400ms 让真宿主 init 先位（VS Code 场景双保险）
    return () => { dead = true; clearTimeout(t); };
  }, []);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 会话内「celltype → 部件文件名」绑定（SandboxCanvas doc 模式「部件绑定」对话框
  // 确认后经 doc.onBind 逐条交来；init 时从宿主 .verilogviz.json bindings 段载入）。
  // Map 实例全会话稳定，makePartSource 闭包直读。B3：落盘持久化经 setDocBindings。
  const bindMapRef = useRef<Map<string, string>>(new Map());
  // R137：bindingsChanged 重灌时需要部件源的另一半——siblings 也留一份镜像
  const siblingsRef = useRef<Sibling[]>([]);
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
      setBindFail(t('这条绑定只在眼前这一回有效：这份文档还没落到盘上，⛔ 有表可写——重开就会丢。'));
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
        setBindFail(t('这条绑定没写成：画布现在还在用它，但盘上没落——重新打开这份文档就会丢。') + ` ${String((err as { message?: string } | undefined)?.message ?? err)}`);
      });
  }, [flashNote]);
  // doc 名字的镜像（handleBind 落盘要用；⛔ 进 useCallback 依赖）
  const docNameRef = useRef<string>('');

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
  // ⚠ 退回后为什么可以直接重装载：doc 模式的编辑本来就 300ms 自动落盘（上面那颗 handleCommit），
  //   所以这里⛔ 存在"还没保存的东西会被吞"——真有的话它已经在盘上，而它自己也会先留成一版。
  // R297：列版／退回这套状态搬进 `useSnapshots`——编译画布是第二张需要它的脸，同一件事⛔ 再写一份。
  // 这一页只交三样：那句"还没落到盘上"的实话、退前先掐掉的东西、退完干什么。
  const docPath = useCallback(() => docNameRef.current, []);
  const snap = useSnapshots(docPath, {
    notOnDisk: t('这份文档还没落到盘上，因此没有上一版可退。'),
    // R295／#194：先掐掉那一发还没推出去的自动保存——它带的是**退回之前**的画布正文（钩子保证这一步先于那一枪）。
    beforeRestore: () => { if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null; } },
    // 交宿主重推一份 init＝画布现读盘上那一份（⛔ 在页面里假装已经把正文换好了）
    onRestored: () => bridgeOpenDoc(docNameRef.current),
  });

  // SandboxCanvas commit → 300ms debounce → edit 推送（content = 全量序列化串）
  const handleCommit = useCallback((json: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      try { bridge()?.postMessage({ vvh: 'doc', op: 'edit', content: json }); }
      catch (e) { console.warn('doc edit 推送失败', e); }
    }, 300);
  }, [bridge]);
  useEffect(() => () => { if (debounceRef.current) clearTimeout(debounceRef.current); }, []);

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
        reason?: string; why?: string;
      } | undefined;
      if (!d) return;
      if (d.vvh === 'doc') {
        // R160（问题S）：宿主 .djs 增删改后推最新部件源——重挂源并踢画布重取 gates 清单
        if (d.op === 'siblings') {
          const siblings = Array.isArray(d.siblings) ? d.siblings : [];
          siblingsRef.current = siblings;
          setPartFileSource(makePartSource(siblings, bindMapRef.current));
          setGatesEpoch((n) => n + 1);
          return;
        }
        // R200／#140：这条线被工程关掉（`.vv/api.json` 的 `surfacesGlobal.doc`）＝**策略拒**，宿主⛔ 动盘。
        // 位置在 init/revert 那颗块**之外**：策略拒⛔ 带 `content`，走那一支会被当成一次文档装载。
        // 话由前端说：宿主只交 `reason`＋一句机器话（把整句中文拼在宿主里＝#143 那一族，切语言也不翻译）。
        if (d.op === 'editRefused') {
          setSaveRefused(d.reason === 'surfaceDenied'
            ? t('这份工程关掉了文档通道（`.vv/api.json` 里的 `surfacesGlobal.doc`）——这一版没能写进文件，你画的还在画布上。')
            : t('这次保存被宿主拒了：') + String(d.why || d.reason || ''));
          return;
        }
        if (d.op === 'bindingsWriteFailed') {
          // 话由前端说（#143 那条口径）：宿主只交 `reason`＋那句机器话，整句中文在这儿拼、切语言也翻译。
          setBindFail(t('绑定表没写成：这一版绑定记录没能落盘——你画的还在画布上，那条提示条也不会自己消失。') + ` ${String(d.why || d.reason || '')}`);
          return;
        }
        if (d.op === 'init' || d.op === 'revert') {
          // 部件解析源必须在画布装载前挂好（loadCells 解析实例时就要能查到定义）
          const siblings = Array.isArray(d.siblings) ? d.siblings : [];
          siblingsRef.current = siblings;
          setPartFileSource(makePartSource(siblings, bindMapRef.current));
          const docName = d.docName || 'circuit.djs';
          docNameRef.current = docName;
          // revert 时另换一颗计数：`content` 常常与状态里那颗逐字相等（commit⛔ 回写状态），
          // 只改 content 拉不动 SandboxCanvas 的重载 ⇒ 屏幕留着没存进去的那版（R169／r154 [6b]）。
          setDoc((cur) => ({
            name: docName, content: d.content ?? '',
            revertAt: d.op === 'revert' ? (cur?.revertAt ?? 0) + 1 : undefined,
          }));
          // ⚠ 只有"宿主写盘失败后拿磁盘真值盖回来"这一形才说话；用户自己点 Revert 那句不带 reason＝⛔ 报"没存进去"
          if (d.op === 'revert' && d.reason === 'writeFailed') setSaveErr(d.why || '');
          // #134：宿主拒写一颗没带正文的坏信封，同样会盖回磁盘真值——这一句由前端说
          // （念宿主那半句中文＝#143 那一族：切了语言它也不翻译）。
          if (d.op === 'revert' && d.reason === 'missingContent') setSaveErr(t('这次保存被拒：信封没带正文，盘上那份原样保留。'));
          // R137：落盘的绑定关系**按本文档的目录链**载入会话表（⛔ await——init 的其余状态先走）
          if (d.op === 'init') {
            getHost().then((h) => h.getAllBindings(docName)).then((saved) => {
              bindMapRef.current.clear();
              for (const [k, v] of Object.entries(saved || {})) bindMapRef.current.set(k, v);
              setPartFileSource(makePartSource(siblings, bindMapRef.current));   // 表变了，重挂部件源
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
          setPartFileSource(makePartSource(siblingsRef.current, bindMapRef.current));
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
      // R146：「写全配置」落表面板回执＝宿主写完并已广播。⛔ remount 重载画布（会吞未保存的
      // 在编辑）——只清 auto 命中账：写进去的记录与画布现用解析同源（写前实解＝写后记录），
      // ⛔ 需要重画；提示条数据源即 autoHits，清账即隐，下次装载自然重新审计。
      if (d.vvh === 'doc' && d.op === 'bindingsWritten') { clearAutoHits(); }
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
  }, [bridge]);

  if (!doc) {
    return (
      <div style={{
        width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: 'var(--text-muted)', fontSize: 'var(--fs-sm)', background: 'var(--canvas-bg)',
      }}>
        {openErr
          ? <div style={{ maxWidth: 460, textAlign: 'center', lineHeight: 1.7 }} data-doc-open-error>
              <div>{t('这份文档没能打开：')}{openErr}</div>
              <div style={{ marginTop: 8 }}>{t('它可能刚被改名或删掉——回首页挑一份还在的。')}</div>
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
      <SettingsDock top={56} />
      {saveErr && (
        <div data-doc-save-error style={{
          position: 'fixed', top: 8, left: '50%', transform: 'translateX(-50%)', zIndex: 90,
          display: 'flex', alignItems: 'center', gap: 10, maxWidth: '86%', padding: '6px 12px',
          background: 'var(--danger-muted)', border: '1px solid var(--danger)', borderRadius: 6,
          color: 'var(--danger)', fontSize: 'var(--fs-sm)', lineHeight: 1.5,
        }}>
          <span>{t('这一版没能写进文件，画布已回到磁盘上的那一份——你刚才改的没保住。')}{saveErr ? ` ${saveErr}` : ''}</span>
          {/* 不自动消失：内容被盖掉这件事必须被看见；给一颗按钮＝就地确认，⛔ 让用户去翻日志或重开应用 */}
          <button className="plain" onClick={() => setSaveErr(null)}>{t('知道了')}</button>
        </div>
      )}
      {/* R200／#140：策略拒的那张脸（黄＝"这条线关着"，⛔ 红＝"东西丢了"）。⛔ 自动消失，给一颗就地确认。 */}
      {saveRefused && (
        <div data-doc-refused style={{
          position: 'fixed', top: 8, left: '50%', transform: 'translateX(-50%)', zIndex: 91,
          display: 'flex', alignItems: 'center', gap: 10, maxWidth: '86%', padding: '6px 12px',
          background: 'rgba(204,167,0,0.14)', border: '1px solid var(--vscode-editorWarning-foreground, #cca700)',
          borderRadius: 6, color: 'var(--vscode-editorWarning-foreground, #cca700)', fontSize: 'var(--fs-sm)', lineHeight: 1.5,
        }}>
          <span>{saveRefused}</span>
          <button className="plain" onClick={() => setSaveRefused(null)}>{t('知道了')}</button>
        </div>
      )}
      {/* R273／#188：绑定表落盘失败那张脸（红＝有东西没写成，但画布⛔ 动、用户改的还在）。
          ⛔ 自动消失，给一颗就地确认——与那颗"盘盖回"的红条分开：那句会谎称"你刚才改的没保住"。 */}
      {bindFail && (
        <div data-doc-bindfail style={{
          position: 'fixed', top: 8, left: '50%', transform: 'translateX(-50%)', zIndex: 92,
          display: 'flex', alignItems: 'center', gap: 10, maxWidth: '86%', padding: '6px 12px',
          background: 'var(--danger-muted)', border: '1px solid var(--danger)', borderRadius: 6,
          color: 'var(--danger)', fontSize: 'var(--fs-sm)', lineHeight: 1.5,
        }}>
          <span>{bindFail}</span>
          <button className="plain" data-doc-bindfail-dismiss onClick={() => setBindFail(null)}>{t('知道了')}</button>
        </div>
      )}
      {/* R299／#192：那条绑定写进了哪颗档（中性・自己退）。⛔ 与红条同一时刻摆两张：
          红条记的是损失（要留住），这条记的是落点（看过就该让位）——同时出现时留红的那句。 */}
      {bindNote && !bindFail && (
        <div data-doc-bindsaved style={{
          position: 'fixed', top: 8, left: '50%', transform: 'translateX(-50%)', zIndex: 92,
          maxWidth: '86%', padding: '6px 12px', borderRadius: 6,
          background: 'var(--bg-elevated)', border: '1px solid var(--border)',
          color: 'var(--text-secondary)', fontSize: 'var(--fs-sm)', lineHeight: 1.5,
        }}>
          <span>{bindNote}</span>
        </div>
      )}
      {/* R289／#191：入口常驻在画布角上——网罩了而⛔ 长出按钮＝用户还是只能对着日志猜（这条线欠的就是这一格）。
          R297／#195：那颗钮与那张单子搬进 `SnapshotEntry`（编译画布挂同一颗：坐标／选择器⛔ 两处各写一遍＝#153 那一族）。 */}
      <SnapshotEntry docName={docNameRef.current} dock={snap} />
      <SandboxCanvas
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
