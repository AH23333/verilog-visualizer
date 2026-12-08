import { useEffect, useState, type MouseEvent } from 'react';
import { t } from '../i18n';
import { bridgeListDocs, bridgeListSources, bridgeNewDoc, bridgeConfigProvenance, bridgeStatus, bridgeInitProject, bridgeOpenExamples, bridgeRevealProjectDir, desktopInvoke, isDesktopShell, type ConfigProvenance, type DocsList, type ShellStatus, type SourcesList } from '../lib/host/desktop';
import { localeSeed } from '../lib/host/locale';
import { getVsCodeApiOrNull } from '../lib/host/vscodeHost';
// R367／#202：应用内打开事件总线（B 刀主人，本文件只消费）——卡片导航/新建文档改发事件，⛔ 整页跳转。
import { requestIdeOpen, type IdeOpenDetail } from './ideBus';
import { errorText } from './errorText';
import { initProjectFailure } from './initProjectError';
import IdeError from './IdeError';
import { rootFirst } from './homeOrder';   // P2 定案：根层优先呈现（大工程里宿主字典序把根层文件埋到清单帽外）
// 批次⑭／§6-B：开工程的"在哪扇窗"决策臂（最近项目/打开文件夹/重开当前根共用，⛔ 各写一套）。
import { openProjectWindow, openOutcomeText, type OpenProjectOutcome } from './openWindowDecision';
// W3／R411·MAP#8：示例目录的**唯一主人**＝shared/examples.ts（扩展壳那颗 QuickPick 读同一份）——
// 桌面侧⛔ 再抄一份清单，也⛔ 让 Rust 再抄一份（同名两义/改一边忘另一边那族）。
import { VERILOG_EXAMPLES } from '../../shared/examples';
function q(rel: string) { return 'doc.html?open=' + encodeURIComponent(rel); }
/**
 * R200／#157：现在开的是**哪颗目录**。路径本身吃宿主 `status` 的 `projectRoot`；
 * R667t：首页只留路径，不再常驻「启动时带的／上次挑的」那串出处注解——只有本会话里
 * 换根这颗少见档仍保留一句，免得把刚换进来的根看成开机根。
 */
function rootLineFor(s: ShellStatus): string {
  const root = s.projectRoot || '';
  // R666b（D5）：`noProjectChosen` 的空根是**正当形**（宿主明说「还没选」），⛔ 与「没答」同一脸。
  if (!root) return s.projectRootSource === 'noProjectChosen'
    ? t('还没选过工程——用欢迎页的「打开工程文件夹…」按钮挑一颗')
    : t('没能问到工程目录（宿主那头没答）。');
  // R666b（D4 随动）：本会话换进来的根报 swappedIn——这一档保留出处，其余档只念路径。
  const how = ({
    swappedIn: t('本会话里换进来的那颗'),
  } as Record<string, string>)[s.projectRootSource ?? ''];
  return how
    ? t('工程目录：{root}（{how}）', { root, how })
    : t('工程目录：{root}', { root });
}
/** 宿主那句带 `[API_*]` 的失败串原样上屏（裁一下长度：首页那一行⛔ 把布局撑破）。 */
function srcQ(rel: string) { return 'index.html?src=' + encodeURIComponent(rel); }
/** R355：`\\?\` 前缀（Windows canonicalize 的 verbatim 形态）剥掉再传——spawn 那头收普通路径。
 *  R371：正主已在 main.rs strip_verbatim 修掉——这颗代擦降级为防御，后续刀可摘。
 *  B45：plainPath/baseName 收编 openRecent.ts 一颗（「打开最近的工程…」共用⛔ 两份漂移）。 */
import { plainPath, baseNameOf as baseName } from './openRecent';

/**
 * R199／#116：这批设置从哪来、哪几颗没认。R667t：正常读档不再常驻一句「设置来自 …」；
 * 只有读不成或确有未识别键时才上屏，且压成一行，别再拿开发说明占首页。
 */
export function provenanceLine(c: ConfigProvenance): string {
  const ignored = c.ignored ?? [];
  if (c.sourceKind === 'unreadable')
    return t('工程设置读取失败，已用默认值（{e}）', { e: String(c.sourceError ?? '').slice(0, 60) });
  if (c.sourceKind !== 'project-file') return '';
  // R200／束23／#158：那颗语言键"写了而⛔ 认"的原文，到今天才有出口——`localeSeed` 一直交得出来，
  // 而⛔ 静默丢掉用户显式写下的东西（束20 那句"点名⛔ 出口"就是这一格）。
  const { ignored: langIgnored } = localeSeed(c.languageRaw);
  if (ignored.length === 0 && !langIgnored) return '';
  const keys = ignored.slice(0, 2).map((i) => i.key).join(', ')
    + (ignored.length > 2 ? ` +${ignored.length - 2}` : '');
  const base = ignored.length
    ? t('有 {n} 项设置未识别（{k}），已用默认值', { n: ignored.length, k: keys })
    : '';
  const langBit = langIgnored
    ? t('界面语言设置未识别（{v}），已用中文', { v: langIgnored.slice(0, 24) })
    : '';
  return [base, langBit].filter(Boolean).join('；');
}

/**
 * 首页：工程里的真文件是默认路径。R1039 起撤掉「本地草稿（只存本地）」与
 * `doc.html#sb` 独立页入口——草稿页没有宿主桥，只会永远停在「正在载入电路文档…」；
 * 文档仍走 `doc.html?open=` 的壳内文档格。空目录不再画「空白编译画布」。
 */
export default function Home() {
  const [docs, setDocs] = useState<string[] | null>(null);
  const [sources, setSources] = useState<string[] | null>(null);
  // R172：宿主交回的"一共几颗/帽有没有咬下去"。为什么要单独两颗数：首页此前只画 `slice(0, 12)` 而⛔ 说
  // 工程里有几颗——桌面壳打开 .djs 的唯一入口就是这张卡，于是第 13 份文档**根本打不开**，屏幕上还一片"就这些"。
  const [docsInfo, setDocsInfo] = useState<{ total: number, truncated: boolean } | null>(null);
  const [srcInfo, setSrcInfo] = useState<{ total: number, truncated: boolean } | null>(null);
  const [allDocs, setAllDocs] = useState(false);
  const [allSrc, setAllSrc] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // R167a：两节各一颗失败原因（⛔ 共用一颗 err：那样"清单没读到"会顶掉"新建失败"，读者分不出是哪件事）
  const [srcErr, setSrcErr] = useState<string | null>(null);
  const [docsErr, setDocsErr] = useState<string | null>(null);
  // R199／#116：设置出处那句（null＝还没读到/读不到，⛔ 用默认值冒充"用户的配置"那件事要说得出）
  const [cfgLine, setCfgLine] = useState<string | null>(null);
  // R200／#157：现在开的是**哪颗目录**、它是怎么被选中的——此前这句只活在窗口标题里，
  // 屏幕上（尤其双击 `.exe` 进来的那次）⛔ 一处说得出（#172 那一族：看得见东西说不出出处）。
  const [rootLine, setRootLine] = useState<string | null>(null);
  // R355／#202：目录本体另存一颗（`rootLine` 只存成句的话）——「在新窗口打开当前工程目录」
  // 那颗按钮要拿**路径本身**发 `vvh_open_project`（⛔ 从句子里反解析：句子是给人念的，不是机器协议）。
  const [rootPath, setRootPath] = useState<string | null>(null);
  // W3／R409·#31：根的**来源**另存一颗——「初始化 .vv 骨架」那颗按钮的诚实脸判据：
  // `noProjectChosen` 档下 rootPath＝exe 安装目录（那颗目录⛔ 是用户的工程），照常放行＝把 .vv
  // 建进安装目录——按钮收起说真话，⛔ 编一颗能按的假入口。
  const [rootSource, setRootSource] = useState<string | null>(null);
  // W3／R409·#31：初始化那一枪的回话（null＝还没发过枪）。成功＝created/kept 幂等报告那句。
  const [initLine, setInitLine] = useState<string | null>(null);
  const [initErr, setInitErr] = useState<string | null>(null);
  const [initBusy, setInitBusy] = useState(false);
  // W3／R411·MAP#8：示例画廊那一族读数。`exampleBusy`＝**正在写入的那颗档名**（null＝没在写）——
  // 按下一颗就把整排钮按住：⛔ 连点三颗＝同一拍里三发写盘，回话只能显示最后一颗（假成功的形状）。
  const [exampleBusy, setExampleBusy] = useState<string | null>(null);
  const [exampleLine, setExampleLine] = useState<string | null>(null);
  const [exampleErr, setExampleErr] = useState<string | null>(null);
  // R357／#202：最近工程清单（Rust 侧 `recent-projects.json` 的真读数——⛔ 编历史：读不到＝空，
  // 那区就不画）。空档＝null（读数未到），读到了哪怕是空数组也照画（桌面壳首启的真实状态）。
  const [recent, setRecent] = useState<string[] | null>(null);
  // 批次⑭／§6-B：开窗决策那句（诚实回退／记住没写成；null＝没话要说）。
  const [openLine, setOpenLine] = useState<string | null>(null);
  // R667pd：开工程＝一次系统目录选择器＋可能 spawn 新窗；连点两颗＝两发并行（两个选择器/两扇窗，
  // 回话只能显示最后一颗）。同 exampleBusy 纪律：在途按住整排开窗口，回执到了才放。
  const [openBusy, setOpenBusy] = useState(false);
  const reportOpen = (r: OpenProjectOutcome): void => {
    // R589（C）：与桌面壳共用那颗成句函数（每路一行）；全空＝null（⛔ 画一条空 note）。
    setOpenLine(openOutcomeText(r) || null);
  };
  // G13（22 号档）：决策臂整条 rejects（桥读档/选框那头炸）＝⛔ unhandled rejection 静默——照实上屏。
  const reportOpenFailure = (e: unknown): void => {
    setOpenLine(t('打开工程没成：{msg}', { msg: errorText(e, 200) }));
  };
  // R667pd：三颗开窗入口（选择文件夹/当前工程/最近清单）共用一颗在途闸——连点只认第一颗。
  const openProject = async (root?: string): Promise<void> => {
    if (openBusy) return;
    setOpenBusy(true);
    try { reportOpen(await openProjectWindow(root)); }
    catch (e) { reportOpenFailure(e); }
    finally { setOpenBusy(false); }
  };
  useEffect(() => {
    if (!isDesktopShell()) { setDocs([]); setSources([]); return; }
    let live = true;
    const poll = setInterval(() => {
      if (!getVsCodeApiOrNull()) return;                       // 垫片等 __TAURI__ 装好
      clearInterval(poll);
      bridgeListDocs().then((r: DocsList) => { if (live) { setDocs(r.docs); setDocsInfo({ total: r.total, truncated: r.truncated }); } })
        // R167a：列目录失败⛔ 念成"工程里没有 .djs"（那两句是**不同的事实**，用户看完会去找文件，
        // 而真因是桥/盘那一头拒了）。宿主那句带 `[API_*]` 的话原样上屏。
        .catch((e) => { if (live) { setDocs([]); setDocsInfo(null); setDocsErr(errorText(e)); } });
      bridgeListSources().then((r: SourcesList) => { if (live) { setSources(r.sources); setSrcInfo({ total: r.total, truncated: r.truncated }); } })
        .catch((e) => { if (live) { setSources([]); setSrcInfo(null); setSrcErr(errorText(e)); } });
      // R199／#116：这批设置从哪来、哪几颗没认——读不到这句也⛔ 拦下首页其余部分（尽力而为）。
      bridgeConfigProvenance().then((c: ConfigProvenance) => { if (live) setCfgLine(provenanceLine(c)); })
        .catch(() => { if (live) setCfgLine(t('没能问到设置的出处（宿主那头没答）。')); });
      // R200／#157：工程目录那一行（读不到⛔ 拦下首页其余部分，同上面那颗的规矩）。
      bridgeStatus().then((s: ShellStatus) => { if (live) { setRootLine(rootLineFor(s)); setRootPath(s.projectRoot || null); setRootSource(s.projectRootSource ?? ''); } })
        .catch(() => { if (live) setRootLine(t('没能问到工程目录（宿主那头没答）。')); });
      // R357／#202：最近工程清单（command 面直读；4 秒帽内桥不亮＝空——那区不画，⛔ 编历史）。
      desktopInvoke<string[]>('vvh_recent_projects').then((r) => { if (live) setRecent(Array.isArray(r) ? r : []); })
        .catch(() => { if (live) setRecent([]); });
    }, 120);
    const kill = setTimeout(() => clearInterval(poll), 4000);  // 桥不亮＝回静态卡（桌面壳旧版/异常）
    return () => { live = false; clearInterval(poll); clearTimeout(kill); };
  }, []);
  // R367／#202：卡片双轨。带 open ⇒ 点下 preventDefault + requestIdeOpen（应用内打开事件，
  // 壳主换格——⛔ 整页跳转把 IdeShell 拆了重开）；href 照旧保留＝中键新窗／回退面（事件
  // 没人听时仍是原来的真页面）。无 open ＝ 原锚点行为，一颗不动。
  // R667t：卡片只留标题／文件名——同一句源码动作说明此前在每张卡下重复，首页最吵的一层。
  // 动作语义靠点击＋标题即可，⛔ 再给每颗卡配一行解释。
  // R667al：示例行只显示短名（去掉末尾的「（行为级…）」括注），完整标题进 title。
  // 解析留给数据主人 shared/examples.ts，这里只做展示裁形。
  const shortExampleTitle = (title: string) => title.replace(/\s*[（(][^（）()]*[）)]\s*$/u, '').trim();
  const card = (href: string, title: string, open?: IdeOpenDetail) => {
    const go = open; // 局部 const＝窄化跟进闭包（参数窄化老 TS 不保证）。
    const onOpen = go
      ? (e: MouseEvent<HTMLAnchorElement>) => { e.preventDefault(); requestIdeOpen(go); }
      : undefined;
    return (
      <a key={href} className="card" href={href} onClick={onOpen}>
        <b className="t" title={title}>{baseName(title)}</b>
      </a>
    );
  };
  // R172：首页一节的脚注——颗数真话＋展开入口。两节（源码/文档）共用这一颗，⛔ 各写一套措辞。
  // 判据来源＝宿主交回的 `total`/`truncated`（⛔ 由卡片数自己算：卡片数是"这里画得下几颗"而⛔"工程里有几颗"）。
  const CARDS_MAX = 12;
  const foot = (items: string[], info: { total: number, truncated: boolean } | null, expanded: boolean, setExpanded: (v: boolean) => void) => {
    const total = info?.total ?? items.length;
    const shown = expanded ? items.length : Math.min(items.length, CARDS_MAX);
    return (
      <>
        {items.length > CARDS_MAX && !expanded && (
          <p className="d" data-home-more>
            <button type="button" className="plain" onClick={() => setExpanded(true)}>{t('展开其余 {n} 份', { n: items.length - CARDS_MAX })}</button>
          </p>
        )}
        {total > shown && <p className="d" data-home-count>{t('共 {total} 份，这里列出 {shown} 份', { total, shown })}</p>}
        {info?.truncated && <p className="d" data-home-truncated>{t('工程里的文件比这更多——这次只读出前 {n} 份（达到读取上限）；没在这一批里的，左侧资源管理器树与 Ctrl+P 快开都能直达全量。', { n: items.length })}</p>}
      </>
    );
  };
  // 新建＝宿主落一份真文件并把画布装上（成功后宿主推 init）。
  // R367／#202：成功后⛔ location.href 整页跳（把 IdeShell 拆了重开）——改发应用内打开事件，
  // 壳主换格把这份文档装上；err 脸照旧。
  const createDoc = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    // R458 / zcode-found 01-P1-3：旧形只在 catch 里复位 busy，成功一次后欢迎格
    // 不重挂 ⇒ 三颗「新建电路文档」按钮永久 disabled。与同文件 initProject/
    // openExample 同款，统一在 finally 复位。
    try { const r = await bridgeNewDoc('circuit'); requestIdeOpen({ kind: 'doc', path: r.opened }); }
    catch (e) { setErr(errorText(e)); }
    finally { setBusy(false); }
  };
  // W3／R409·#31：初始化 .vv 骨架（宿主幂等——已存在一颗不覆只补缺；回话＝created/kept 报告，
  // 扩展壳同语义主人 `verilogViz.initProject` 命令，两壳各一条首跑写出腿）。
  const initProject = async () => {
    if (initBusy) return;
    setInitBusy(true); setInitErr(null);
    try {
      const r = await bridgeInitProject();
      setInitLine(t('.vv 骨架已就绪：新建 {c} 件，保留 {k} 件', { c: r.created.length, k: r.kept.length }));
    } catch (e) { setInitErr(errorText(e)); }
    setInitBusy(false);
  };
  // R413／MAP#10 后半颗：打开**当前工程根**那一层（宿主那颗无实参臂＝root 归宿主拿，桥⛔ 传路径）。
  // 与「初始化 .vv 骨架」共用同一道 `noProjectChosen` 闸：那一档的 rootPath＝exe 安装目录，
  // 给它一颗"打开工程目录"＝把安装目录当用户的工程亮出去＝⛔ 假入口（R409 同款裁量）。
  // 成功＝屏幕上真多出一扇文件管理器（⛔ 一条"已打开"横幅＝看不见的那一侧⛔ 有证人）；失败＝宿主原句走现成那颗 `errorText()`。
  const [revealDirBusy, setRevealDirBusy] = useState(false);
  const [revealDirErr, setRevealDirErr] = useState<string | null>(null);
  const revealProjectDir = async () => {
    if (revealDirBusy) return;
    setRevealDirBusy(true); setRevealDirErr(null);
    try { await bridgeRevealProjectDir(); } catch (e) { setRevealDirErr(errorText(e)); }
    setRevealDirBusy(false);
  };
  // W3／R411·MAP#8：示例画廊——点一颗 → 交宿主落 `examples/`（**重名让位由宿主回包说**，前端⛔ 自算 `(n)`：
  // 那颗主人＝protocol.rs::unique_name，与 createFile／另存同一条）→ 再走两档**现成**进路：
  // 源码格（⇔ 扩展壳 showTextDocument）与编译画布（⇔ compileAndShow，CanvasApp 的 key={src} 首帧自动编译）。
  // 失败＝宿主原句上屏（⛔ 静默、⛔ "按了没反应"＝#153/#166 那一族）；裁剪走现成那颗 `errorText()`，
  // 首页这三张脸（新建/骨架/示例）共用同一位主人＝同一长度上限，⛔ 各裁各的。
  const openExample = async (fileName: string, source: string) => {
    if (exampleBusy !== null) return;
    setExampleBusy(fileName); setExampleErr(null);
    try {
      const r = await bridgeOpenExamples(fileName, source);
      requestIdeOpen({ kind: 'src', path: r.path, name: r.path });
      requestIdeOpen({ kind: 'canvas', src: r.path, name: r.path });
      setExampleLine(t('示例已写入 {p}：{b} 字节', { p: r.path, b: r.bytes }));
      // F1（loomy 卷二）：成功腿补共盘表刷新拍——刚写进 examples/ 的那颗 .v 要长到首页
      // 「编译画布」那节卡里（此前清单只在挂载时拉一次：写完回首页看，列表还是旧的＝
      // 「落了盘但屏幕说没有」）。复用挂载那颗 bridgeListSources 臂（⛔ 新起第二套刷新）；
      // 刷新失败**保旧清单**（⛔ 空数组覆盖：旧值仍真只是过时，抹掉＝把有过的事实
      // 销了），但要说出来（现成那颗 srcErr 失败脸——⛔ 静默吞，F9 判例）。
      bridgeListSources().then((r2: SourcesList) => { setSources(r2.sources); setSrcInfo({ total: r2.total, truncated: r2.truncated }); })
        .catch((e2) => { setSrcErr(errorText(e2)); });
    } catch (e) { setExampleErr(errorText(e)); }
    setExampleBusy(null);
  };
  return (
    <div className="home" role="region" aria-label={t('首页')} aria-busy={busy || initBusy || exampleBusy !== null || revealDirBusy || openBusy}>
      {/* ：欢迎页照 VS Code 欢迎页——**左对齐两栏**（左＝「开始」＋「最近」，右＝工程内容卡），
          退役旧的居中卡片流。锚一颗不少：data-home-* 全保留（活闸族/tauriMirror 咬着）。 */}
      <div className="welcome-head">
        <h1>Verilog Visualizer</h1>
        <div className="sub">{t('数字电路画布 · 仿真 · 沙盒工作台')}</div>
      </div>
      <div className="welcome-cols" data-home-cols>
        {/* 左栏（VS Code 欢迎页的 Start/Recent 列） */}
        <div className="welcome-left" data-home-col-start>
          {/* ：桌面壳主入口（用户点名痛点②）——「打开工程文件夹」此前只有菜单那一条暗道
              （工程 → 在新窗口打开工程…），首页没有任何一颗按钮。hero 只画给桌面壳（isDesktopShell）：
              VS Code webview 误载本页时⛔ 出现点了没反应的按钮。
              R358：照 VS Code「开始」——链接行列表（图标＋文字），退役渐变大按钮。 */}
          {isDesktopShell() && (
            <section className="wsec" data-home-hero>
              <h2 className="wsec-title">{t('开始')}</h2>
              <button type="button" className="wrow wrow-primary" data-home-open-folder aria-disabled={openBusy || undefined} onClick={() => void openProject()}>
                <span className="codicon codicon-folder-opened" aria-hidden="true" />{openBusy ? t('正在打开…') : t('打开工程文件夹…')}
              </button>
              {/* B72：欢迎页四件套之「新建」（VS Code 欢迎页「新建文件」位——流程与右栏文档节同枪）。 */}
              <button type="button" className="wrow" data-home-new-doc onClick={createDoc} aria-disabled={busy || undefined}>
                <span className="codicon codicon-new-file" aria-hidden="true" />{t('新建电路文档')}
              </button>
              {err && <IdeError error={err} context="home" title={t('新建文档失败')} compact data-home-new-doc-note="" />}
              {rootPath && (
                <button type="button" className="wrow" data-home-reopen-root aria-disabled={openBusy || undefined}
                  onClick={() => void openProject(plainPath(rootPath))}>
                  <span className="codicon codicon-link" aria-hidden="true" />{t('在新窗口打开当前工程')}
                </button>
              )}
              {/* 批次⑭／§6-B：开窗决策那句（诚实回退／记住没写成）。R589（C）：那句现在分段——
                  `whiteSpace:'pre-line'` 才吃得到换行（与桌面 notice 那张脸同尺，`notice.ts:78`）。 */}
              {openLine && <div className="recent-path" role="status" data-home-open-note style={{ marginTop: 6, whiteSpace: 'pre-line' }}>{openLine}</div>}
              {/* W3／R409·#31：「初始化 .vv 骨架」。noProjectChosen 档下 rootPath＝exe 安装目录——
                  照常放行＝把 .vv 建进安装目录；那档收起按钮、说实话（⛔ 一颗按了就写错地方的假入口）。 */}
              {rootSource === 'noProjectChosen' ? (
                <p className="d" data-home-init-none>{t('还没挑工程目录——先「打开工程文件夹…」')}</p>
              ) : rootSource !== null && (
                <button type="button" className="wrow" data-home-init onClick={initProject} aria-disabled={initBusy || undefined}>
                  <span className="codicon codicon-json" aria-hidden="true" />{initBusy ? t('正在初始化…') : t('初始化 .vv 骨架')}
                </button>
              )}
              {initLine && <p className="d" role="status" data-home-init-note>{initLine}</p>}
              {initErr && (() => {
                const fail = initProjectFailure(initErr);
                return (
                  <IdeError
                    error={fail.message}
                    context="home"
                    title={t('初始化工程失败')}
                    detail={fail.detail}
                    action={fail.detail ? t('在工程的 .vv/api.json 里允许 host.initProject，或重建工程配置后再试。') : undefined}
                    data-home-init-note=""
                  />
                );
              })()}
              {/* R413／MAP#10 后半颗：工程根那一层的出口（同一道 noProjectChosen 闸，⛔ 假入口） */}
              {rootSource !== null && rootSource !== 'noProjectChosen' && (
                <button type="button" className="wrow" data-home-reveal-dir onClick={revealProjectDir} aria-disabled={revealDirBusy || undefined}>
                  <span className="codicon codicon-folder-opened" aria-hidden="true" />{revealDirBusy ? t('正在打开文件夹…') : t('在文件管理器里打开工程文件夹')}
                </button>
              )}
              {revealDirErr && <IdeError error={revealDirErr} context="home" title={t('打开文件夹失败')} compact data-home-reveal-note="" />}
            </section>
          )}
          {/* W3／R411·MAP#8：示例画廊（桌面此前查无进路）。清单主人＝`shared/examples.ts`——
              与扩展壳那颗 QuickPick 读**同一份**（⛔ 在这里列第二份名字，也⛔ 让 Rust 再抄一份），
              每颗按下＝宿主写盘 → 回真落点 → 开源码格＋编译画布（两档现成进路）。
              正文长度与让位名⛔ 在前端算：都由宿主回包说（六道拒单＋快照网同一实现体）。
              与 hero 同一道 `isDesktopShell()` 闸＝那颗按钮只有桌面壳按得动（扩展壳⛔ 出现点了没反应的入口）。 */}
          {isDesktopShell() && (
          <section className="wsec" data-home-examples>
            <h2 className="wsec-title">{t('示例电路')}</h2>
            {VERILOG_EXAMPLES.map((e) => (
              <button type="button" key={e.fileName} className="wrow wrow-example" data-home-example={e.fileName} title={`${t(e.title)} · ${t(e.description)}`}
                aria-disabled={exampleBusy !== null || undefined} onClick={() => void openExample(e.fileName, e.source)}>
                <span className="wrow-label">{shortExampleTitle(t(e.title))}</span><span className="d">{exampleBusy === e.fileName ? t('写入中…') : e.fileName}</span>
              </button>
            ))}
            {exampleLine && <p className="d" role="status" data-home-examples-note>{exampleLine}</p>}
            {exampleErr && <IdeError error={exampleErr} context="home" title={t('示例电路加载失败')} compact data-home-examples-note="" />}
          </section>
          )}
          {/* ：最近工程清单（Rust 侧 recent-projects.json 的真读数；空清单＝不画，⛔ 编历史）。
              每颗走那颗共用开窗决策臂（openProjectWindow 带 root；在哪扇窗＝window.openFoldersInNewWindow 说了算）。
              R358：照 VS Code「最近」——主行工程名（baseName）＋次行整串路径（muted）。 */}
          {recent && recent.length > 0 && (
            <section className="wsec recent" data-home-recent>
              <h2 className="wsec-title">{t('最近工程')}</h2>
              {recent.slice(0, 5).map((r) => (
                <button type="button" key={r} className="recent-row" data-home-recent-item aria-disabled={openBusy || undefined}
                  onClick={() => void openProject(plainPath(r))}>
                  <span className="codicon codicon-folder" aria-hidden="true" />
                  <span className="recent-name" title={baseName(r)}>{baseName(r)}</span>
                  <span className="recent-path" title={r}>{r}</span>
                </button>
              ))}
            </section>
          )}
        </div>
        {/* 右栏（工程内容卡） */}
        <div className="welcome-right" data-home-col-content>
          {sources && (
            <>
              <h2 className="sec">{t('Verilog 工程')}</h2>
              {srcErr ? (
                <IdeError error={srcErr} context="home" title={t('Verilog 清单没能读出来')} data-home-list-error="" />
              ) : sources.length === 0 ? (
                <p className="d" role="status">{t('工程目录里还没有 Verilog 源码。')}</p>
              ) : (
                <>
                  {/* R367：壳内点卡＝应用内打开事件（画布格装这份源码）；href 只喂中键/回退面。
                      P2 定案：根层优先呈现（rootFirst——大工程里宿主字典序把根层文件埋到清单帽外；
                      只动呈现序，颗数真话照旧吃宿主 total/truncated）。 */}
                  <div className="grid">{(allSrc ? rootFirst(sources) : rootFirst(sources).slice(0, CARDS_MAX)).map((s) => card(srcQ(s), s, { kind: 'canvas', src: s, name: s }))}</div>
                </>
              )}
              {sources.length > 0 && foot(sources, srcInfo, allSrc, setAllSrc)}
            </>
          )}
          {docs && (
            <>
              <h2 className="sec">{t('工程文档')}</h2>
              {docsErr ? (
                <>
                  <IdeError error={docsErr} context="home" title={t('工程文档清单没能读出来')} data-home-list-error="" />
                  <p className="d">
                    <button type="button" className="plain" onClick={createDoc} aria-disabled={busy || undefined}>{t('新建电路文档')}</button>
                  </p>
                </>
              ) : docs.length === 0 ? (
                <p className="d" role="status">
                  {t('工程目录里还没有电路文档。')}
                  <button type="button" className="plain" onClick={createDoc} aria-disabled={busy || undefined}>{t('新建电路文档')}</button>
                  {/* B72：失败回执单显——左栏「开始」的 data-home-new-doc-note 是主人（⛔ 两处各挂一份）。 */}
                </p>
              ) : (
                <>
                  {/* R367：壳内点卡＝应用内打开事件（文档格装这份 .djs）；href 只喂中键/回退面。
                      P2 定案：根层优先呈现（与源码节同一颗 rootFirst）。 */}
                  <div className="grid">{(allDocs ? rootFirst(docs) : rootFirst(docs).slice(0, CARDS_MAX)).map((d) => card(q(d), d, { kind: 'doc', path: d, name: d }))}</div>
                  {foot(docs, docsInfo, allDocs, setAllDocs)}
                </>
              )}
            </>
          )}
          {/* R1039：空目录不画「空白编译画布」——那名字像一键出图，点进去却先要你选 .v。
              只有工程里真有源码时，才给「先选源码」的诚实入口；「本地草稿（只存本地）」废案已撤。 */}
          {sources && sources.length > 0 && (
            <>
              <h2 className="sec">{t('工作台')}</h2>
              <div className="grid">
                {card('index.html', t('编译画布（先选源码）'), { kind: 'canvas', src: null })}
              </div>
            </>
          )}
        </div>
      </div>
      {/* ：设置的出处与"哪几颗没认"上屏（data 锚给假宿主活验档）。92-1：live region 常驻
          （⛔ 与内容同帧插入——读屏对「节点插入即带文本」不保证播报），空态不留高度。 */}
      <p className="d" data-home-config role="status" aria-live="polite" aria-atomic="true">{cfgLine}</p>
      {/* ：当前工程目录（路径真值；桌面壳状态栏已有同一颗，首页不再重复——R667v）。 */}
      {rootLine && !isDesktopShell() && <p className="d" data-home-root>{rootLine}</p>}
    </div>
  );
}
