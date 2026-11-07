/**
 * P5-7：集成终端面板（底面板第三 tab——VS Code Terminal 最小正形）。
 *
 * 会话语义（照宿主 term.rs，⛔ 自发明）：
 *   · 开＝**复用优先**：bridgeTermList 有活会话就 attach（面板重开⛔ 重造 shell——会话真源在
 *     宿主，UI 只是它的脸）；没有才 bridgeTermOpen；
 *   · 回放＝read(since:0)（环缓冲帽内全量——断了由 lost 区间照实说破）；
 *   · 数据＝**事件推送**：term-data 信号到才 read（seq 台账本组件——⛔ 轮询灌通道）；输入走
 *     xterm onData → base64 → write（⛔ 事件层再编码——onData 已按 UTF-8 交付）；
 *   · 生死＝term-exit 推送与 read 的 exited/exitCode 两面汇合；进程退出 ⛔ 自动收尸
 *     （VS Code 同款——留着给你看输出，重开是人工动作）；
 *   · 关面板 ⛔ 杀会话（keep-mounted——切 tab 只是 hidden〔BottomPanel 注〕，卸载只在整壳收）；
 *   · 闸＝宿主 ALLOW_CLOSED（默认关——门要人亲手开）：诚实门脸＋打开 .vscode/settings.json
 *     的快捷路（写设置 ⛔ 我们代笔——指到档前，用户自己落笔）。
 * 边界自知（诚实）：v1 单会话（多终端〔tab 族/分栏〕不在射程——宿主 TERM_SESSION_CAP 收着，
 *   UI 不做第二颗会话的脸）；非 Windows 壳宿主 UNSUPPORTED 拒单原样上屏。
 */
import { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { t } from '../i18n';
import {
  bridgeTermOpen, bridgeTermWrite, bridgeTermRead, bridgeTermResize, bridgeTermClose, bridgeTermList,
} from '../lib/host/desktop';
import {
  b64encodeUtf8, asTermDataPush, asTermExitPush, makeSliceDecoder, lostNoteText,
} from './termSession';
import { requestIdeOpen } from './ideBus';

/** 宿主那句带 `[API_*]` 的失败串原样上屏（ExplorerOps why 同款主人——裁 160）。 */
const why = (e: unknown) => String((e as Error)?.message || e).slice(0, 160);

type TermPhase = 'boot' | 'ready' | 'exited' | 'gated' | 'dead';

export default function TerminalPanel({ visible }: { visible: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const idRef = useRef<number | null>(null);
  const seqRef = useRef(0);
  const decoderRef = useRef(makeSliceDecoder());
  const [phase, setPhase] = useState<TermPhase>('boot');
  const [err, setErr] = useState<string | null>(null);

  // 开会话/复用＋接线（整颗 effect 一挂——boot 重走靠 bootTick 翻面）。
  const [bootTick, setBootTick] = useState(0);
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    let term = termRef.current;
    if (!term) {
      term = new Terminal({
        fontFamily: "var(--vv-mono, 'Cascadia Code', 'JetBrains Mono', Consolas, monospace)",
        fontSize: 13,
        scrollback: 5000,
      });
      const fit = new FitAddon();
      term.loadAddon(fit);
      term.open(el);
      fitRef.current = fit;
      termRef.current = term;
    }
    const fit = fitRef.current!;
    let disposed = false;
    // P5-7 真机验收闸的探针面（__vvTermProbe＝闸约只读口：xterm 实例经它暴露给 CDP——渲染/滚动/
    // 缓冲的真读数都从这颗出；⛔ 产品功能消费〔双下划线族＝调试面不是 API〕）。
    (window as unknown as { __vvTermProbe?: () => Terminal | null }).__vvTermProbe = () => termRef.current;
    const dataSub = term.onData((d) => {
      const id = idRef.current;
      if (id === null) return;   // 会话没起来＝输入落不进（门脸阶段照实哑）
      void bridgeTermWrite(id, b64encodeUtf8(d)).catch(() => { /* 写失败＝宿主拒；死面由 read/exit 两腿报 */ });
    });
    // ② 右键＝VS Code copyPaste 语义：有选中＝复制、无选中＝粘贴（⛔ 弹 WebView2 默认菜单——
    //  那颗菜单的「粘贴」不经 xterm，会绕过 onData 直接塞进 textarea）。剪贴板读写炸＝照实哑
    //  （WebView2 权限策略拒——⛔ 发明 fallback 装能贴）。
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      if (term.hasSelection()) {
        const sel = term.getSelection();
        if (sel !== '') void navigator.clipboard?.writeText(sel).catch(() => { /* 权限拒＝照实哑 */ });
        return;
      }
      void navigator.clipboard?.readText().then((text) => {
        if (text !== '') term.paste(text);   // term.paste＝走 onData 同一颗（⛔ 绕过输入链直写）
      }).catch(() => { /* 权限拒＝照实哑 */ });
    };
    el.addEventListener('contextmenu', onContextMenu);
    // 事件腿：只收本会话的 term-data/term-exit（过滤形状住 termSession——⛔ 这里再写判据）。
    // ⑤ 打磨（真机验收读数驱动——tests/p57-term-ui-gate.log 在案）：洪水期 term-data 信号暴雨，
    //  旧形**每信号各发一颗 read**（N 信号＝N 并发 RPC＝桥队列堵死〔10k 行洪水中 list RPC
    //  22s 的真机读数〕）；改**合流排干**：在读时新信号只立脏旗，一颗落地后连追到 seq 齐——
    //  信号不丢（脏旗兜着）而 RPC 收敛成串；读失败＝跳出等下颗信号（seq 没动⛔ 前进丢一片）。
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
          let hasData = false;
          try {
            const r = await bridgeTermRead(id, seqRef.current);
            if (disposed) return;
            seqRef.current = r.to;
            const note = r.lost ? lostNoteText(r.lost) : '';
            hasData = note !== '' || r.data !== '';
            if (hasData) term.write(note + decoderRef.current.push(r.data));
            if (r.exited) setPhase('exited');
          } catch { break; /* 读失败＝跳出等下颗信号（seq 没动——⛔ 前进丢掉一片） */ }
          // 有货就连追（读到空＝排干：洪水期 RPC 数 ≪ 信号数〔合流〕而吞吐回到 IO 速——
          //  ⛔ 等下颗信号再领一颗〔上一版串行每信号一颗，10k 行 87s 的真机读数〕）；
          //  空转帽 200 颗防长冲把这条腿顶死在洪水上（帽后下颗信号自然接力）。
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
        drain();
        return;
      }
      const xp = asTermExitPush(e.data);
      if (xp !== null && xp.id === id) {
        setPhase('exited');
        term.write(`\r\n${t('[进程已退出（退出码 {code}）]', { code: xp.exitCode })}\r\n`);
      }
    };
    window.addEventListener('message', onMsg);
    // 尺寸腿：容器量出来 → fit → 宿主 resize（hidden〔display:none〕量不出格＝跳过⛔ 塞 0×0）。
    const ro = new ResizeObserver(() => {
      if (el.offsetWidth === 0) return;
      fit.fit();
      const id = idRef.current;
      if (id !== null && term!.cols > 0 && term!.rows > 0) {
        void bridgeTermResize(id, term!.cols, term!.rows).catch(() => { /* resize 拒＝宿主夹界在收 */ });
      }
    });
    ro.observe(el);

    // 开/复用：list 有活会话就 attach（回放 since=0），没有才 open。
    (async () => {
      try {
        const list = await bridgeTermList();
        const alive = list.sessions.filter((s) => !s.exited);
        let id: number;
        if (alive.length > 0) id = alive[0].id;
        else {
          fit.fit();
          const o = await bridgeTermOpen({ cols: term.cols, rows: term.rows });
          id = o.id;
        }
        if (disposed) return;
        idRef.current = id;
        const r = await bridgeTermRead(id, 0);   // 回放环缓冲（帽内全量——缺口 lost 说破）
        if (disposed) return;
        seqRef.current = r.to;
        const note = r.lost ? lostNoteText(r.lost) : '';
        if (note || r.data) term.write(note + decoderRef.current.push(r.data));
        setPhase(r.exited ? 'exited' : 'ready');
      } catch (e) {
        if (disposed) return;
        const msg = why(e);
        if (msg.includes('ALLOW_CLOSED')) setPhase('gated');
        else { setErr(msg); setPhase('dead'); }
      }
    })();
    return () => {
      disposed = true;
      dataSub.dispose();
      window.removeEventListener('message', onMsg);
      el.removeEventListener('contextmenu', onContextMenu);
      ro.disconnect();
      // 会话 ⛔ 跟着杀（真源在宿主——重开面板回放接着用）；xterm DOM 留（keep-mounted 不卸载本件）。
    };
  }, [bootTick]);

  // visible 翻面＝补 fit（hidden 期量不出格——回来这颗补枪＋把真尺寸报给宿主）。
  useEffect(() => {
    if (!visible) return;
    const el = hostRef.current;
    const term = termRef.current;
    const fit = fitRef.current;
    if (!el || !term || !fit || el.offsetWidth === 0) return;
    fit.fit();
    const id = idRef.current;
    if (id !== null && term.cols > 0 && term.rows > 0) {
      void bridgeTermResize(id, term.cols, term.rows).catch(() => { /* 同上 */ });
    }
  }, [visible]);

  /** 回收（kill）＝关会话＋清本地台账；重开＝boot 重走（⛔ 自动——VS Code 同款人工动作）。 */
  const kill = (): void => {
    const id = idRef.current;
    idRef.current = null;
    seqRef.current = 0;
    if (id !== null) void bridgeTermClose(id).catch(() => { /* 不在册＝NOT_FOUND 真话——本地已清，算同义 */ });
    termRef.current?.reset();
    setPhase('dead');
    setErr(null);
  };
  const reopen = (): void => {
    decoderRef.current = makeSliceDecoder();   // 新会话新解码器（跨片状态⛔ 带过来）
    seqRef.current = 0;
    setErr(null);
    setPhase('boot');
    setBootTick((n) => n + 1);
  };

  return (
    <div className="vv-term" data-workbench-terminal>
      <div className="vv-term-bar">
        {phase === 'ready' && (
          <button type="button" className="vv-bp-filter-sev" data-workbench-terminal-kill
            title={t('回收终端')} aria-label={t('回收终端')} onClick={kill}>
            <span className="codicon codicon-trash" />
          </button>
        )}
        {(phase === 'dead' || phase === 'exited') && (
          <button type="button" className="vv-bp-filter-sev" data-workbench-terminal-reopen
            title={t('重开终端')} aria-label={t('重开终端')} onClick={reopen}>
            <span className="codicon codicon-refresh" />
          </button>
        )}
      </div>
      <div className="vv-term-host" ref={hostRef} data-workbench-terminal-host />
      {phase === 'gated' && (
        <div className="vv-term-gate" data-workbench-terminal-gate>
          <span className="codicon codicon-lock" />
          <p>{t('终端默认关——shell 是任意进程执行面，这门要人亲手开。在工程设置里把 verilogViz.terminal.enabled 设为 true 再重试。')}</p>
          <div className="vv-term-gate-actions">
            <button type="button" className="vv-bp-filter-sev" data-workbench-terminal-open-settings
              onClick={() => requestIdeOpen({ kind: 'src', path: '.vscode/settings.json' })}>
              {t('打开 .vscode/settings.json')}
            </button>
            <button type="button" className="vv-bp-filter-sev" data-workbench-terminal-retry
              onClick={reopen}>{t('重试')}</button>
          </div>
        </div>
      )}
      {phase === 'dead' && err !== null && (
        <div className="vv-term-gate" data-workbench-terminal-error>
          <span className="codicon codicon-error" />
          <p>{t('终端起不来：')}{err}</p>
        </div>
      )}
    </div>
  );
}
