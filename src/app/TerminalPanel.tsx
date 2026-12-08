/**
 * P5-7：集成终端面板（底面板第三 tab——VS Code Terminal 最小正形）。
 * B70：多会话（父会话新一轮第二件）——tab 条＋新建＋关闭确认＋元数据持久。
 *
 * 会话语义（照宿主 term.rs，⛔ 自发明）：
 *   · 开＝**复用优先**：bridgeTermList 有活会话就 attach（面板重开⛔ 重造 shell——会话真源在
 *     宿主，UI 只是它的脸）；没有才 bridgeTermOpen；
 *   · tab 切换＝**整屏回放**（term.reset 后 read(since:0)——环缓冲帽内全量，缺口 lost 照实
 *     说破；**⛔ 两会话共用一块缓冲〔历史必串〕**）；每会话的 seq/流式解码器各存各的（切走不丢）；
 *   · 数据＝**事件推送**：term-data 信号到才 drain（合流排干——P5-7 打磨旧章）；输入走
 *     xterm onData → base64 → write（⛔ 事件层再编码）；
 *   · 关闭＝**活会话必确认**（「有前台进程」的精确判定在宿主——前端没这颗 RPC，宁可多确认
 *     一次〔杀错正在跑的 build 不可逆〕）；已退出＝静默收；关面板 ⛔ 杀会话（keep-mounted）；
 *   · 命名＝**OSC 标题优先**（ConPTY 推控制台标题——cmd/PowerShell/跑起来的程序自己会改题，
 *     「随进程名自动起名」的真数据源）；cwd 基名兜底＋#2/#3 去重（⛔「终端 1/2」假名）；
 *   · 持久＝**元数据**（顺序/标题/活动位按工程根进 localStorage）：窗口重载（宿主进程还在）
 *     ＝真会话全在、标题照贴；**app 重启＝宿主清零 → 墓碑 tab**（名字留着，点击才重开——
 *     ⛔ 自动复活已死的 shell〔父会话原话〕）；
 *   · 闸＝宿主 ALLOW_CLOSED（默认关——门要人亲手开）：诚实门脸＋风险确认后由宿主代写设置，
 *     成功后重试原动作；打开 .vscode/settings.json 只留作次要入口。
 * 边界自知（诚实）：切换回放＝环缓冲帽内全量（更早的历史只有宿主有〔lost 洞照实标〕）；
 *   进程名没有 RPC（pid 在册——命名走 OSC/cwd，照实注）。
 */
import { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { t } from '../i18n';
import IdeError from './IdeError';
import {
  bridgeTermOpen, bridgeTermWrite, bridgeTermRead, bridgeTermResize, bridgeTermClose, bridgeTermList, bridgeTermInterrupt, bridgeTermEnable, bridgeStatus, bridgeClipboardReadText,
} from '../lib/host/desktop';
import {
  b64encodeUtf8, asTermDataPush, asTermExitPush, makeSliceDecoder, lostNoteText, isInterruptKey, interruptNoteText,
} from './termSession';
import {
  reconcileTabs, restoreTabs, persistOf, activeAfterClose, confirmCloseText, dedupTitle, termTabFace,
  termTokenGet, termTokenSet, termTokenDel,   // R394：会话凭证保管所（RT-32② 接线——open 存/五族 op 带）
  type TermTabMeta, type TermPersistShape, type TermRowLike,
} from './termSessions';
import { requestIdeOpen } from './ideBus';
import { errorText } from './errorText';
import { showNotice } from './noticeService';
import { showConfirm } from './quickInput/quickInputService';
// B74：xterm 主题与壳同源（xterm 不吃 CSS 变量——建端喂值＋dataset 观察重喂；themeTokens 单一真源）。
import { xtermThemeFor, themeIdForDataset } from './themeTokens';

/** 宿主那句带 `[API_*]` 的失败串原样上屏（共享 errorText 统一裁 160）。 */

/** cwd 基名兜底（工程根末段——⛔ 编进程名〔pid 在册但前端没有读名的 RPC〕）。 */
const baseOf = (p: string): string => p.split(/[\\/]/).filter((s) => s !== '').pop() ?? 'shell';

/** 持久档读写（localStorage——坏档/写不进＝这轮不持（⛔ 炸面板）；键按工程根分档）。 */
function loadPersist(root: string): TermPersistShape | null {
  try {
    const raw = localStorage.getItem(`vvh.wb.term.${root}`);
    if (raw === null) return null;
    const j = JSON.parse(raw) as Partial<TermPersistShape>;
    if (!Array.isArray(j.order) || typeof j.titles !== 'object' || j.titles === null || !Array.isArray(j.ghosts)) return null;
    return { order: j.order as number[], titles: j.titles as Record<string, string>, active: typeof j.active === 'number' ? j.active : null, ghosts: j.ghosts as string[] };
  } catch { return null; }
}
function savePersist(root: string, tabs: readonly TermTabMeta[], active: number | null): void {
  if (root === '') return;   // 没工程根＝没归属（⛔ 跨工程串档）
  try { localStorage.setItem(`vvh.wb.term.${root}`, JSON.stringify(persistOf(tabs, active))); } catch { /* 写不进＝这轮不持 */ }
}

type TermPhase = 'boot' | 'ready' | 'gated' | 'dead';

export default function TerminalPanel({ visible }: { visible: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const idRef = useRef<number | null>(null);
  /** 每会话一份的流式账（切走不丢——seq/解码器各归各 id〔⛔ 共用＝历史必串〕）。 */
  const rtRef = useRef(new Map<number, { seq: number; decoder: ReturnType<typeof makeSliceDecoder> }>());
  /** 每会话的合并推送台账（suppressed 累计——合并 ≠ 丢失〔数据本体零丢〕，但 ⛔ 静默不显示；
   *  真丢行走 read 回包 lost 那条链〔lostNoteText〕，两条措辞线 ⛔ 混）。 */
  const mergedRef = useRef(new Map<number, number>());
  const [mergedCount, setMergedCount] = useState(0);
  const seqRef = useRef(0);
  const decoderRef = useRef(makeSliceDecoder());
  const [tabs, setTabs] = useState<TermTabMeta[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [phase, setPhase] = useState<TermPhase>('boot');
  const [err, setErr] = useState<string | null>(null);
  const [enableErr, setEnableErr] = useState<string | null>(null);
  const [enabling, setEnabling] = useState(false);
  const enablingRef = useRef(false);
  const retryRef = useRef<(() => Promise<void>) | null>(null);
  const [root, setRoot] = useState('');

  // 工程根读数（持久分档＋命名兜底——一次读定，⛔ 每拍问）。
  useEffect(() => {
    void bridgeStatus().then((s) => setRoot(s.projectRoot ?? '')).catch(() => { /* 读不出＝不持久（照实哑） */ });
  }, []);
  const cwdBase = root === '' ? 'shell' : baseOf(root);
  // 持久拍：tabs/活动位一变就落（⛔ 记 seq/输出——那是宿主环缓冲的账）。
  useEffect(() => { savePersist(root, tabs, activeId); }, [root, tabs, activeId]);

  /** 贴标题（OSC 来路只打活动 tab——⛔ 别 tab 的旧题被顶；⛔ 墓碑被顶）。 */
  const setTabTitle = (id: number, title: string): void => {
    if (title.trim() === '') return;
    setTabs((ts) => ts.map((m) => (m.id === id && !m.ghost && m.title !== title ? { ...m, title } : m)));
  };

  /** attach 一颗会话：整屏回放（reset＋read(since:0)——切 tab＝切屏，⛔ 共用缓冲）。
   *  解码器换新（这颗的新屏配新解码账——跨片状态⛔ 带过来）；seq 从回包的 to 续。
   *  UI-31：attach 代次守卫——快速切 tab 时旧回包晚到，不得 reset/写屏覆盖新会话。 */
  const attachSeqRef = useRef(0);
  const attach = async (term: Terminal, id: number): Promise<boolean> => {
    const gen = ++attachSeqRef.current;
    term.reset();
    decoderRef.current = makeSliceDecoder();
    seqRef.current = 0;
    idRef.current = id;
    const r = await bridgeTermRead(id, 0, termTokenGet(id) ?? '');
    if (gen !== attachSeqRef.current || idRef.current !== id) return false;
    seqRef.current = r.to;
    const note = r.lost ? lostNoteText(r.lost) : '';
    if (note || r.data) term.write(note + decoderRef.current.push(r.data));
    rtRef.current.set(id, { seq: seqRef.current, decoder: decoderRef.current });
    setMergedCount(mergedRef.current.get(id) ?? 0);   // 切屏＝合并台账随会话换脸
    setActiveId(id);
    return true;
  };

  /** UI-135：只认本窗持有凭证的宿主会话。别的窗口开的会话 list 只有 id/题，
   *  没有 token——绝不自动接管（读/写/关都会被宿主 NOT_APPROVED 拒）。 */
  const ownedSessions = (sessions: readonly TermRowLike[]): TermRowLike[] =>
    sessions.filter((s) => termTokenGet(s.id) !== null);

  const showTerminalGate = (retry: () => Promise<void>): void => {
    retryRef.current = retry;
    setEnableErr(null);
    setErr(null);
    setPhase('gated');
  };

  // 开会话/复用＋接线（整颗 effect 一挂——boot 重走靠 bootTick 翻面）。
  const [bootTick, setBootTick] = useState(0);
  // B74：主题跟随（xterm 不吃 CSS 变量——dataset 变即重喂 options.theme；端还没建＝no-op
  //  〔建端那一刻构造参已喂现档〕。Monaco 的 MutationObserver 同款先例）。
  useEffect(() => {
    const obs = new MutationObserver(() => {
      const term = termRef.current;
      if (!term) return;
      term.options.theme = xtermThemeFor(themeIdForDataset(document.documentElement.dataset.ideTheme));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ide-theme'] });
    return () => obs.disconnect();
  }, []);
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    let term = termRef.current;
    if (!term) {
      term = new Terminal({
        fontFamily: "var(--vv-mono, 'Cascadia Code', 'JetBrains Mono', Consolas, monospace)",
        fontSize: 13,
        scrollback: 5000,
        // R667tq：终端画面是 canvas，缺省不给读屏任何文本——开 xterm 的屏幕阅读器模式，
        // 由它维护隐藏行/活区，把输出逐行读出来（VS Code 终端同款能力）。
        screenReaderMode: true,
        // B74：主题与壳同源（⛔ 吃 xterm 缺省黑——浅色档下终端一块黑〔一处亮一处暗〕）。
        theme: xtermThemeFor(themeIdForDataset(document.documentElement.dataset.ideTheme)),
      });
      const fit = new FitAddon();
      term.loadAddon(fit);
      term.open(el);
      // xterm 自带的输入 textarea 可访问名是硬编码英文 “Terminal input”；中文界面下读屏会中英混读。
      term.textarea?.setAttribute('aria-label', t('终端输入'));
      fitRef.current = fit;
      termRef.current = term;
      // ③ Ctrl+C＝interrupt（缺陷一：\x03 字节进 ConPTY 输入管不产生 CTRL_C_EVENT——钉死的死路
      //  ⛔ 走；键照按，落点＝interrupt op〔杀前台子树，term.rs 档头 L19-L23〕）。
      //  有选中＝放行 xterm 默认复制（⛔ 抢复制键——VS Code 同款）；无选中掐断默认
      //  （return false＝\x03 落不进 onData），提示措辞只写「已终止前台进程」（⛔「已发送中断」族、
      //  ⛔ 清理窗承诺——纯算子 interruptNoteText 单源）。
      //  ⚠ 挂在**建端这一次**：handler 无 disposable，而本件 keep-mounted 端只造一回——
      //  挂 effect 主干会随 bootTick 重跑叠挂（一按 N 发 interrupt）。闭包吃 t0（局部常量——
      //  ⛔ 吃 let 的 term：TS 窄不进闭包，重跑期变量还会再赋值）。
      const t0 = term;
      term.attachCustomKeyEventHandler((e) => {
        if (!isInterruptKey(e)) return true;
        if (t0.hasSelection()) return true;
        const id = idRef.current;
        if (id === null) return true;
        void bridgeTermInterrupt(id, termTokenGet(id) ?? '')
          .then((r) => { t0.write(interruptNoteText(r)); })
          .catch(() => { /* 拒单（NOT_FOUND/已退场）＝照实哑——生死面由 read/exit 两腿报 */ });
        return false;
      });
    }
    const fit = fitRef.current!;
    let disposed = false;
    // P5-7 真机验收闸的探针面（__vvTermProbe＝闸约只读口：xterm 实例经它暴露给 CDP——渲染/滚动/
    // 缓冲的真读数都从这颗出；⛔ 产品功能消费〔双下划线族＝调试面不是 API〕）。
    (window as unknown as { __vvTermProbe?: () => Terminal | null }).__vvTermProbe = () => termRef.current;
    const dataSub = term.onData((d) => {
      const id = idRef.current;
      if (id === null) return;   // 会话没起来＝输入落不进（门脸阶段照实哑）
      void bridgeTermWrite(id, b64encodeUtf8(d), termTokenGet(id) ?? '').catch(() => { /* 写失败＝宿主拒；死面由 read/exit 两腿报 */ });
    });
    // ② 右键＝VS Code copyPaste 语义：有选中＝复制、无选中＝粘贴（⛔ 弹 WebView2 默认菜单——
    //  那颗菜单的「粘贴」不经 xterm，会绕过 onData 直接塞进 textarea）。读取走宿主 CF_UNICODETEXT 桥，
    //  ⛔ navigator.clipboard.readText——WebView2 的权限提示会把右键粘贴挂数分钟。
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      if (term.hasSelection()) {
        const sel = term.getSelection();
        if (sel !== '') void navigator.clipboard?.writeText(sel).catch(() => { /* 权限拒＝照实哑 */ });
        return;
      }
      void bridgeClipboardReadText().then(({ text }) => {
        if (text !== '') term.paste(text);   // term.paste＝走 onData 同一颗（⛔ 绕过输入链直写）
      }).catch(() => { /* 宿主拒＝照实哑；剪贴板占用由下一次右键重试 */ });
    };
    el.addEventListener('contextmenu', onContextMenu);
    // 标题腿：OSC 0/2（ConPTY 推控制台标题——cmd/PowerShell/程序自己改题）只贴活动 tab。
    const titleSub = term.onTitleChange((title) => {
      const id = idRef.current;
      if (id !== null) setTabTitle(id, title);
    });
    // 事件腿：term-data 合流排干（P5-7 打磨旧章——在读时新信号只立脏旗，有货连追读到空）；
    //  term-exit＝那颗 tab 标 exited（留着给人看输出——⛔ 自动收尸）。
    const drainRef = { reading: false, dirty: false };
    const drain = () => {
      const id = idRef.current;
      if (id === null || disposed) return;
      if (drainRef.reading) { drainRef.dirty = true; return; }
      drainRef.reading = true;
      void (async () => {
        let guard = 0;
        for (;;) {
          drainRef.dirty = false;
          let hasData: boolean;
          try {
            const r = await bridgeTermRead(id, seqRef.current, termTokenGet(id) ?? '');
            // R458 / zcode-found 01-P1-1：切 tab 后 attach() 已把 seqRef 归零、
            // 换了 decoder；旧会话的在途回包若照写，会用旧的大序号覆盖新会话
            // 并把旧数据写进当前屏（串屏／丢段）。会话 id 变了就直接丢这一发。
            if (disposed || idRef.current !== id) return;
            seqRef.current = r.to;
            const note = r.lost ? lostNoteText(r.lost) : '';
            hasData = note !== '' || r.data !== '';
            if (hasData) term.write(note + decoderRef.current.push(r.data));
            if (r.exited) setTabs((ts) => ts.map((m) => (m.id === id ? { ...m, exited: true } : m)));
          } catch { break; /* 读失败＝跳出等下颗信号（seq 没动——⛔ 前进丢掉一片） */ }
          // 有货就连追（读到空＝排干：洪水期 RPC 数 ≪ 信号数〔合流〕而吞吐回到 IO 速）；
          // 空转帽 200 颗防长冲顶住（帽后下颗信号自然接力）。
          if (!hasData && !drainRef.dirty) break;
          if (++guard >= 200) break;
        }
      })().finally(() => { drainRef.reading = false; });
    };
    const onMsg = (e: MessageEvent) => {
      const id = idRef.current;
      if (id === null) return;
      const dp = asTermDataPush(e.data);
      if (dp !== null && dp.id === id) {
        if (dp.suppressed > 0) {
          // 合并推送照实说（⛔ 静默）：累计台账＋条显——措辞「合并」族，⛔ 沾「丢失」〔没丢〕。
          const n = (mergedRef.current.get(id) ?? 0) + dp.suppressed;
          mergedRef.current.set(id, n);
          setMergedCount(n);
        }
        drain();
        return;
      }
      const xp = asTermExitPush(e.data);
      if (xp !== null && xp.id === id) {
        setTabs((ts) => ts.map((m) => (m.id === id ? { ...m, exited: true } : m)));
        term.write(`\r\n${t('[进程已退出（退出码 {code}）]', { code: xp.exitCode })}\r\n`);
      }
    };
    window.addEventListener('message', onMsg);
    // 尺寸腿：容器量出来 → fit → 宿主 resize（hidden〔display:none〕量不出格＝跳过⛔ 塞 0×0）。
    // R1044：拖布局时 ResizeObserver 每帧都来；xterm 的 fit＋reflow 很贵，逐帧跑会把
    // 侧栏宽/面板高拖成幻灯片。合并到「最后一帧后 80ms」再量一次，拖拽期只让 CSS 走布局。
    let roFitTimer: number | null = null;
    const ro = new ResizeObserver(() => {
      if (el.offsetWidth === 0) return;
      if (roFitTimer !== null) window.clearTimeout(roFitTimer);
      roFitTimer = window.setTimeout(() => {
        roFitTimer = null;
        if (disposed || el.offsetWidth === 0) return;
        fit.fit();
        const id = idRef.current;
        if (id !== null && term!.cols > 0 && term!.rows > 0) {
          void bridgeTermResize(id, term!.cols, term!.rows, termTokenGet(id) ?? '').catch(() => { /* resize 拒＝宿主夹界在收 */ });
        }
      }, 80);
    });
    ro.observe(el);

    // 开/复用：持久档 → reconcile（窗口重载＝全量真会话照贴标题；app 重启＝墓碑）；
    // 名册空且没墓碑＝开第一颗（VS Code 同款——面板开＝有终端）。
    (async () => {
      try {
        const list = await bridgeTermList();
        if (disposed) return;
        const owned = ownedSessions(list.sessions);
        const saved = root === '' ? null : loadPersist(root);
        let next = reconcileTabs([], owned, cwdBase);
        if (saved !== null) {
          const restored = restoreTabs(saved, owned, cwdBase);
          if (restored !== null) next = restored;
        }
        setTabs(next);
        const firstAlive = next.find((m) => !m.ghost && !m.exited) ?? next.find((m) => !m.ghost);
        if (firstAlive !== undefined) {
          fit.fit();
          await attach(term, firstAlive.id);
          if (!disposed) setPhase('ready');
        } else if (next.length === 0) {
          // 名册空且没墓碑＝开第一颗（⛔ 留空脸——终端面板没有终端是假面板）
          fit.fit();
          const o = await bridgeTermOpen({ cols: term.cols, rows: term.rows });
          termTokenSet(o.id, o.token);   // R394：凭证入保管所（sessionStorage——窗生命周期=会话生命周期）
          if (disposed) return;
          setTabs([{ id: o.id, title: cwdBase, exited: false, ghost: false }]);
          await attach(term, o.id);
          if (!disposed) setPhase('ready');
        } else {
          // 全墓碑＝等用户点（⛔ 自动复活已死的 shell）
          setPhase('ready');
        }
      } catch (e) {
        if (disposed) return;
        const msg = errorText(e);
        if (msg.includes('ALLOW_CLOSED')) {
          showTerminalGate(async () => {
            setPhase('boot');
            setBootTick((n) => n + 1);
          });
        } else { setErr(msg); setPhase('dead'); }
      }
    })();
    return () => {
      disposed = true;
      if (roFitTimer !== null) window.clearTimeout(roFitTimer);
      dataSub.dispose();
      titleSub.dispose();
      window.removeEventListener('message', onMsg);
      el.removeEventListener('contextmenu', onContextMenu);
      ro.disconnect();
      // 会话 ⛔ 跟着杀（真源在宿主——重开面板回放接着用）；xterm DOM 留（keep-mounted 不卸载本件）。
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- boot 一挂：root/bootTick 翻面才重走（cwdBase 由 root 派生随行）
  }, [bootTick, root]);

  // visible 翻面＝补 fit（hidden 期量不出格——回来这颗补枪＋把真尺寸报给宿主）。
  // B70：同拍**重对账**——面板藏起来期间宿主名册可能变了（外部开的会话/别处关的），回来现拉
  //  一次 reconcile（⛔ 轮询——visible 翻面是唯一触发）；活跃位没挂＝贴第一颗活的。
  useEffect(() => {
    if (!visible) return;
    const el = hostRef.current;
    const term = termRef.current;
    const fit = fitRef.current;
    if (el && term && fit && el.offsetWidth !== 0) {
      fit.fit();
      const id = idRef.current;
      if (id !== null && term.cols > 0 && term.rows > 0) {
        void bridgeTermResize(id, term.cols, term.rows, termTokenGet(id) ?? '').catch(() => { /* 同上 */ });
      }
    }
    void (async () => {
      try {
        const list = await bridgeTermList();
        const owned = ownedSessions(list.sessions);
        setTabs((ts) => {
          const next = reconcileTabs(ts, owned, cwdBase);
          if ((idRef.current === null || !next.some((m) => m.id === idRef.current)) && termRef.current) {
            const first = next.find((m) => !m.ghost && !m.exited) ?? next.find((m) => !m.ghost);
            if (first !== undefined) void attach(termRef.current, first.id);
          }
          return next;
        });
      } catch { /* 名册读不出＝上批原样（下拍再对） */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- visible 翻面触发（cwdBase/attach 是渲染期稳定引用）
  }, [visible]);

  /** 切 tab（⛔ 乱序：先存当前账再整屏回放目标颗——历史不串不丢的最低成本）。 */
  const switchTo = async (id: number): Promise<void> => {
    const term = termRef.current;
    const m = tabs.find((x) => x.id === id);
    if (!term || !m || m.ghost || id === idRef.current) return;
    // 当前账入册（seq 现值——下颗回来接着领）
    const curId = idRef.current;
    if (curId !== null) rtRef.current.set(curId, { seq: seqRef.current, decoder: decoderRef.current });
    const rt = rtRef.current.get(id);
    const attached = await attach(term, id);
    if (!attached) return;   // UI-31：已被更晚的切换取代，⛔ 用旧账覆盖新会话
    if (rt) seqRef.current = Math.max(seqRef.current, rt.seq);   // 回放后到 to 已涵盖旧账（⛔ 倒退）
    void bridgeTermResize(id, term.cols, term.rows, termTokenGet(id) ?? '').catch(() => { /* resize 拒＝宿主夹界在收 */ });
  };

  /** 新建一颗（宿主帽它自己收〔TOO_MANY 原话上屏——⛔ 前端抄帽数〕；命名＝dedup 兜底〔OSC 一到换题〕）。 */
  const newSession = async (): Promise<void> => {
    const term = termRef.current;
    if (!term) return;
    try {
      const fit = fitRef.current!;
      fit.fit();
      const o = await bridgeTermOpen({ cols: term.cols, rows: term.rows });
      termTokenSet(o.id, o.token);
      setTabs((ts) => [...ts, { id: o.id, title: dedupTitle(cwdBase, new Set(ts.map((m) => m.title))), exited: false, ghost: false }]);
      await attach(term, o.id);
      void bridgeTermResize(o.id, term.cols, term.rows, o.token).catch(() => { /* 同上 */ });
    } catch (e) {
      const msg = errorText(e);
      if (msg.includes('ALLOW_CLOSED')) showTerminalGate(newSession);
      else { setErr(msg); setPhase('dead'); }
    }
  };

  // R466（用户验收③⑤）：顶部菜单「终端(T)▸新建终端」的进面板臂——面板已在场的那一拍
  // （壳把面板开到终端 tab 后再点）收到 vv-term-new＝真开一颗新会话（上面那颗 newSession
  // 主人，bridgeTermOpen 既有通道；⛔ 第二套开终端路）。面板刚挂载那拍收不到事件＝boot
  // 自己开第一颗（「面板开＝有终端」既有语义——两拍都真）。每渲染刷新 ref（闭包⛔ 焊旧 tabs）。
  const newSessionRef = useRef(newSession);
  newSessionRef.current = newSession;
  useEffect(() => {
    const onNew = (): void => { void newSessionRef.current(); };
    window.addEventListener('vv-term-new', onNew);
    return () => window.removeEventListener('vv-term-new', onNew);
  }, []);

  // R666q（c14）：顶部菜单「终端(T)▸杀死当前终端」的收口——closeSession 同一颗主人
  //（活会话必确认弹〔下面那颗〕、已退＝静默收、墓碑＝摘——⛔ 本臂另开第二套关终端路）。
  // 无活动会话＝静默 no-op（boot「面板开＝有终端」语义在场，tabs 真空手＝没东西可杀不说谎）。
  const killRef = useRef<() => void>(() => undefined);
  killRef.current = () => { if (activeId !== null) void closeSession(activeId); };
  useEffect(() => {
    const onKill = (): void => { killRef.current(); };
    window.addEventListener('vv-term-kill', onKill);
    return () => window.removeEventListener('vv-term-kill', onKill);
  }, []);

  /** 关一颗：活＝必确认（宿主没「有前台进程」RPC——宁可多确认一次）；已退出＝静默收。 */
  const closeSession = async (id: number): Promise<boolean> => {
    const m = tabs.find((x) => x.id === id);
    if (!m) return false;
    if (m.ghost) {
      // 墓碑＝只摘（没东西可杀——它的 shell 早就死了）
      setTabs((ts) => ts.filter((x) => x.id !== id));
      return true;
    }
    if (!m.exited) {
      const ok = await showConfirm({ title: t('关闭终端会话'), message: confirmCloseText(m.title), confirmLabel: t('杀掉'), cancelLabel: t('取消') });
      if (!ok) return false;
    }
    try {
      await bridgeTermClose(id, termTokenGet(id) ?? '');
    } catch (e) {
      const msg = errorText(e);
      // NOT_FOUND＝宿主已经不在册（本地摘账同义）；其余（含 NOT_APPROVED/宿主 IO 错）必须留页签并上屏。
      if (!msg.includes('NOT_FOUND')) {
        showNotice(t('关闭终端会话失败：{msg}', { msg }), { severity: 'error' });
        return false;
      }
    }
    termTokenDel(id);
    rtRef.current.delete(id);
    const next = tabs.filter((x) => x.id !== id);
    setTabs(next);
    if (idRef.current === id) {
      idRef.current = null;
      const nxt = activeAfterClose(tabs, id);
      if (nxt !== null && termRef.current) await attach(termRef.current, nxt);
      else setActiveId(null);
    }
    return true;
  };

  /** R667tu：删掉一颗页签后焦点不能掉 body——先落新活动页签，没了落「新建终端」。 */
  const focusAfterTerminalClose = (): void => {
    requestAnimationFrame(() => {
      const selected = document.querySelector<HTMLElement>('[data-workbench-term-tab][aria-selected="true"]');
      const anyTab = document.querySelector<HTMLElement>('[data-workbench-term-tab]');
      (selected ?? anyTab ?? document.querySelector<HTMLElement>('[data-workbench-terminal-new]'))?.focus();
    });
  };


  /** 墓碑点击＝重开新壳（名字沿用——OSC 一到就换它自己的题；⛔ 自动复活〔用户亲手点〕）。 */
  const respawnGhost = async (ghostId: number): Promise<void> => {
    const term = termRef.current;
    if (!term) return;
    const g = tabs.find((x) => x.id === ghostId);
    if (!g?.ghost) return;
    try {
      const o = await bridgeTermOpen({ cols: term.cols, rows: term.rows });
      // UI-29/136：重开墓碑/已退会话也必须先存 token，再 attach；否则后续读/写/关全 NOT_APPROVED。
      termTokenSet(o.id, o.token);
      setTabs((ts) => ts.map((m) => (m.id === ghostId ? { ...m, id: o.id, exited: false, ghost: false } : m)));
      await attach(term, o.id);
    } catch (e) {
      const msg = errorText(e);
      if (msg.includes('ALLOW_CLOSED')) showTerminalGate(async () => respawnGhost(ghostId));
      else { setErr(msg); setPhase('dead'); }
    }
  };

  const enableTerminal = async (): Promise<void> => {
    if (enablingRef.current) return;
    enablingRef.current = true;
    try {
      const ok = await showConfirm({
        title: t('启用终端'),
        message: t('启用终端会在工程 .vscode/settings.json 中写入 verilogViz.terminal.enabled: true。终端中的 shell 可执行任意进程，可能修改或删除文件。确认启用吗？'),
        confirmLabel: t('启用终端'),
        cancelLabel: t('取消'),
        danger: true,
        anchor: 'terminal-enable',
      });
      if (!ok) return;
      setEnabling(true);
      setEnableErr(null);
      const receipt = await bridgeTermEnable();
      if (receipt.enabled !== true) throw new Error(t('宿主没有确认终端已启用'));
      const retry = retryRef.current;
      retryRef.current = null;
      setErr(null);
      setPhase('ready');
      if (retry) await retry();
    } catch (e) {
      setEnableErr(errorText(e));
    } finally {
      enablingRef.current = false;
      setEnabling(false);
    }
  };

  /** 回收当前活动会话（kill）＝closeSession 的快捷路；重开＝boot 重走（⛔ 自动）。 */
  const reopen = (): void => {
    retryRef.current = null;
    rtRef.current.clear();
    setEnableErr(null);
    setErr(null);
    setPhase('boot');
    setBootTick((n) => n + 1);
  };

  const activeTab = tabs.find((m) => m.id === activeId);

  return (
    <div className="vv-term" data-workbench-terminal>
      <div className="vv-term-bar">
        {/* B70：会话 tab 条（标题＝OSC 优先/cwd 兜底＋去重；已退出＝灰；墓碑＝斜体重开）。 */}
        <div className="vv-term-tabs" role={tabs.length ? 'tablist' : undefined}
          aria-orientation={tabs.length ? 'horizontal' : undefined} aria-label={tabs.length ? t('终端会话') : undefined}>
          {tabs.map((m) => {
            const face = termTabFace(m.title, cwdBase);
            return (
              // R667tt：关闭钮不再塞进 role=tab（nested-interactive）；页签保持单停点，
              // 关闭当前会话改由 tablist 外的钮＋Delete 键承担。
              <div key={m.id} className={'vv-term-tab' + (m.id === activeId ? ' vv-term-tab-on' : '') + (m.exited ? ' vv-term-tab-dead' : '') + (m.ghost ? ' vv-term-tab-ghost' : '')}
                id={`vv-term-tab-${m.id}`}
                role="tab" aria-selected={m.id === activeId} tabIndex={m.id === activeId ? 0 : -1}
                aria-controls="vv-term-host"
                aria-keyshortcuts="Delete"
                aria-label={m.ghost ? t('上次的会话 {title}（点击重开新 shell）', { title: face }) : m.exited ? t('{title}（已退出）', { title: face }) : t('会话 {title}', { title: face })}
                data-workbench-term-tab={m.id}
                onClick={() => { if (m.ghost) void respawnGhost(m.id); else void switchTo(m.id); }}
                onKeyDown={(e) => {
                  const idx = tabs.findIndex((t) => t.id === m.id);
                  let next = -1;
                  if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
                  else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
                  else if (e.key === 'Home') next = 0;
                  else if (e.key === 'End') next = tabs.length - 1;
                  else if (e.key === 'Delete') {
                    e.preventDefault();
                    void closeSession(m.id).then((closed) => { if (closed) focusAfterTerminalClose(); });
                    return;
                  } else if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (m.ghost) void respawnGhost(m.id); else void switchTo(m.id);
                    return;
                  }
                  if (next < 0) return;
                  e.preventDefault();
                  const nodes = e.currentTarget.closest('[role="tablist"]')?.querySelectorAll<HTMLElement>('[data-workbench-term-tab]');
                  nodes?.[next]?.focus();
                  const target = tabs[next];
                  // 方向键只搬焦点：墓碑（ghost）是「点击/Enter 才重开」的动作项，
                  // ⛔ 路过就 respawn——旧形 ArrowRight 扫过一条墓碑会顺手开一个新 shell。
                  if (target && !target.ghost) void switchTo(target.id);
                }}
                title={m.ghost ? t('上次的会话（点击重开新 shell）') : m.exited ? t('{title}（已退出）', { title: face }) : (face !== m.title ? `${face}｜${m.title}` : face)}>
                {m.exited && !m.ghost && <span className="codicon codicon-debug-stop" aria-hidden="true" />}
                <span className="vv-term-tab-title">{face}</span>
              </div>
            );
          })}
        </div>
        {activeTab && (
          <button type="button" className="vv-term-tab-active-close" data-workbench-term-close-active
            title={activeTab.ghost ? t('摘掉这条墓碑') : t('关闭当前会话')}
            aria-label={activeTab.ghost ? t('摘掉这条墓碑') : t('关闭当前会话')}
            onClick={() => { void closeSession(activeTab.id).then((closed) => { if (closed) focusAfterTerminalClose(); }); }}>
            <span className="codicon codicon-close" aria-hidden="true" />
          </button>
        )}
        {/* R667pl：新建终端钮原在 role=tablist 里＝tablist 混入非 tab 子项（空会话时整条
            tablist 只有这颗钮，屏幕阅读器报「标签列表」却没有任何标签）。挪到 tablist 外。 */}
        <button type="button" className="vv-term-tab-new" data-workbench-terminal-new
          title={t('新建终端')} aria-label={t('新建终端')}
          onClick={() => void newSession()}>
          <span className="codicon codicon-plus" aria-hidden="true" />
        </button>
        {/* 合并推送台账（照实说 ⛔ 静默）：suppressed 累计——合并 ≠ 丢失〔数据本体零丢〕；
            真丢行的措辞在 lostNoteText 那条线（「输出有缺口」），两条线 ⛔ 混。 */}
        {mergedCount > 0 && (
          <span className="vv-term-merged" data-workbench-terminal-merged role="status" aria-live="polite"
            title={t('宿主把 {n} 条输出合并为一次推送（50ms 窗内合并——数据没丢；真丢行时会单独标「输出有缺口」）', { n: mergedCount })}>
            {t('合并推送 {n} 条（数据没丢）', { n: mergedCount })}
          </span>
        )}
      </div>
      <div className="vv-term-host" ref={hostRef} data-workbench-terminal-host id="vv-term-host" role="tabpanel"
        aria-labelledby={activeId ? `vv-term-tab-${activeId}` : undefined}
        aria-label={activeId ? undefined : t('终端')} />
      {phase === 'boot' && tabs.length === 0 && (
        <div className="vv-term-exit-note" data-workbench-terminal-booting role="status" aria-live="polite">
          {t('正在连接终端…')}
        </div>
      )}
      {tabs.length === 0 && phase === 'ready' && (
        <div className="vv-term-gate" data-workbench-terminal-empty role="status" aria-live="polite">
          <p>{t('没有会话了——点 ＋ 新建一颗。')}</p>
        </div>
      )}
      {activeTab?.exited && !activeTab.ghost && (
        <div className="vv-term-exit-note" data-workbench-terminal-exited role="status" aria-live="polite">
          {t('这颗会话的进程已退出（输出留屏——× 收掉它或开新会话）。')}
        </div>
      )}
      {phase === 'gated' && (
        <div className="vv-term-gate" data-workbench-terminal-gate role="status" aria-live="polite">
          <span className="codicon codicon-lock" aria-hidden="true" />
          <p>{t('终端默认关闭。启用后，shell 可执行任意进程；请只在信任当前工程时开启。')}</p>
          {enableErr !== null && (
            <IdeError error={enableErr} context="problem" title={t('启用终端失败')} compact data-workbench-terminal-enable-error="" />
          )}
          <div className="vv-term-gate-actions">
            <button type="button" className="vv-bp-filter-sev" data-workbench-terminal-enable
              aria-busy={enabling}
              aria-disabled={enabling || undefined} onClick={() => void enableTerminal()}>
              {enabling ? t('正在启用…') : t('启用终端')}
            </button>
            <button type="button" className="vv-bp-filter-sev" data-workbench-terminal-open-settings
              aria-disabled={enabling || undefined} onClick={() => { if (!enabling) requestIdeOpen({ kind: 'src', path: '.vscode/settings.json' }); }}>
              {t('打开 .vscode/settings.json')}
            </button>
            <button type="button" className="vv-bp-filter-sev" data-workbench-terminal-retry
              aria-disabled={enabling || undefined} onClick={() => { if (!enabling) reopen(); }}>{t('重试')}</button>
          </div>
        </div>
      )}
      {phase === 'dead' && err !== null && (
        <div className="vv-term-gate" data-workbench-terminal-error>
          <IdeError error={err} context="problem" title={t('终端起不来')} compact />
        </div>
      )}
    </div>
  );
}
