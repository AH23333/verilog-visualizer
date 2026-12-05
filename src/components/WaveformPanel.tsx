// Live waveform viewer — samples named nets from the running digitaljs engine
import { X } from 'lucide-react';
import { t } from '../i18n';   // i18n：中文原文即键（I18N_DESIGN §二）
import { waveTransitionsToCsv, downloadWaveText, downloadWavePng } from '../lib/waveExport';   // R634：导出形（CSV/PNG）
// (poll link.get('signal') + circuit.tick) and renders a scrolling digital
// waveform. Self-drawn canvas; no joint/MonitorView coupling (per feasibility doc).

import { useEffect, useRef, useState, useCallback } from 'react';

interface WaveformPanelProps {
  getChannels: () => { name: string; bits: number }[];
  getSample: () => { tick: number; values: Record<string, string> } | null;
  /** change to reset history (new circuit / drill) */
  resetKey: string;
  onClose: () => void;
  /**
   * R103：**只有运行态才随时间移动**。暂停/停止时停止采样、冻结时间窗，
   * 让用户能停在某一刻反复查看多个输入输出的波形（以前暂停后曲线还在爬）。
   */
  running?: boolean;
}

const WINDOW_TICKS = 600;     // visible time span
const ROW_H = 26;
const GUTTER = 110;
const POLL_MS = 60;

interface Transition { t: number; v: string }

function hexVal(bin: string): string {
  if (!bin || /[xz]/i.test(bin)) return 'x';
  // R636：BigInt——parseInt 在 >53 位总线静默失真（Number 精度墙），且与 waveExport 导出列
  // （radixLabel 同 BigInt）两套口径＝同一条总线屏上读数≠CSV 读数。屏上与导出必须同码。
  try { return BigInt('0b' + bin).toString(16); } catch { return 'x'; }
}

export default function WaveformPanel({ getChannels, getSample, resetKey, onClose, running = true }: WaveformPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const histRef = useRef<Map<string, Transition[]>>(new Map());
  const lastRef = useRef<Map<string, string>>(new Map());
  const curTickRef = useRef(0);
  const [channels, setChannels] = useState<{ name: string; bits: number }[]>([]);

  // reset history when the displayed circuit changes
  useEffect(() => {
    histRef.current = new Map();
    lastRef.current = new Map();
    const chs = getChannels();
    setChannels(chs);
    for (const c of chs) histRef.current.set(c.name, []);
  }, [resetKey, getChannels]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const dpr = window.devicePixelRatio || 1;
    const W = wrap.clientWidth, H = channels.length * ROW_H + 26;
    if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
      canvas.width = W * dpr; canvas.height = H * dpr;
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const css = getComputedStyle(document.documentElement);
    const bg = css.getPropertyValue('--canvas-bg').trim() || '#0d0d13';
    const fg = css.getPropertyValue('--text-muted').trim() || '#888';
    const accent = css.getPropertyValue('--accent').trim() || '#6366f1';
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const t1 = curTickRef.current;
    const t0 = t1 - WINDOW_TICKS;
    const plotW = W - GUTTER - 8;
    const x = (t: number) => GUTTER + Math.max(0, Math.min(1, (t - t0) / (t1 - t0))) * plotW;

    channels.forEach((ch, i) => {
      const base = 20 + i * ROW_H;
      ctx.fillStyle = fg;
      ctx.font = '11px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(ch.name.slice(0, 15), 6, base + 4);

      const hist = histRef.current.get(ch.name) || [];
      if (ch.bits === 1) {
        ctx.strokeStyle = accent; ctx.lineWidth = 1.5; ctx.globalAlpha = 1;
        ctx.beginPath();
        let started = false;
        let prevY = 0;
        for (const tr of hist) {
          const px = x(tr.t);
          const py = tr.v[0] === '1' ? base - 7 : tr.v[0] === '0' ? base + 5 : base - 1;
          if (!started) { ctx.moveTo(px, py); started = true; }
          else { ctx.lineTo(px, prevY); ctx.lineTo(px, py); }
          prevY = py;
        }
        ctx.stroke();
      } else {
        // bus: alternate shaded segments + hex labels
        ctx.strokeStyle = accent; ctx.fillStyle = accent; ctx.lineWidth = 1;
        let idx = 0;
        for (const tr of hist) {
          const xa = x(tr.t), xb = x(idx + 1 < hist.length ? hist[idx + 1].t : t1);
          if (xb - xa > 1) {
            ctx.globalAlpha = idx % 2 === 0 ? 0.35 : 0.12;
            ctx.beginPath();
            const off = xb - xa > 8 ? 4 : 0;
            ctx.moveTo(xa + off, base - 7); ctx.lineTo(xb, base - 7); ctx.lineTo(xb - off, base + 5); ctx.lineTo(xa, base + 5);
            ctx.closePath(); ctx.fill();
            ctx.globalAlpha = 1;
            if (xb - xa > 26) { ctx.fillStyle = fg; ctx.fillText('h' + hexVal(tr.v), xa + off + 3, base + 3); ctx.fillStyle = accent; }
          }
          idx++;
        }
        ctx.globalAlpha = 1;
      }
    });
  }, [channels]);

  // poll + redraw。R103：**running=false 时只重绘、不采样也不推进时间窗** ⇒ 曲线定格在那一刻。
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.hidden) return; // 可见性门（W3）：隐藏时不采样不重绘，回前台 ≤60ms 追平
      if (!running) { draw(); return; }
      const s = getSample();
      if (!s) return;
      curTickRef.current = s.tick;
      for (const [name, v] of Object.entries(s.values)) {
        let hist = histRef.current.get(name);
        // 新出现的通道（如刚放置的器件）自动补入，无需重开面板
        if (!hist) {
          hist = [];
          histRef.current.set(name, hist);
          const bits = Math.max(1, String(v).length);
          setChannels(prev => prev.some(c => c.name === name) ? prev : [...prev, { name, bits }].slice(-24));
        }
        // R636 定罪②：首观测可能吃到桥的兜底 'x'（坏值/未挂线单字符）⇒ 总线被立成 1-bit 行，
        // 之后多位跳变全被 v[0] 折成 MSB——按观测宽度**单向自愈** bits（只升不降：位宽声明
        // 缺失时的唯一真相就是引擎吐出的位串长）。同引用返回＝零空转重渲染。
        const vLen = Math.max(1, String(v).length);
        if (vLen > 1) {
          setChannels(prev => {
            const c = prev.find((x) => x.name === name);
            if (!c || c.bits >= vLen) return prev;
            return prev.map((x) => (x === c ? { ...x, bits: vLen } : x));
          });
        }
        const last = lastRef.current.get(name);
        if (last === undefined) { hist.push({ t: s.tick, v }); lastRef.current.set(name, v); }
        else if (last !== v) { hist.push({ t: s.tick, v }); lastRef.current.set(name, v); }
        if (hist.length > 900) hist.splice(0, hist.length - 900);
      }
      draw();
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [getSample, draw, running]);

  useEffect(() => { draw(); }, [draw]);

  return (
    <div style={{ borderTop: '1px solid var(--border)', background: 'var(--surface)', display: 'flex', flexDirection: 'column', maxHeight: 240 }}>
      <div className="flex items-center justify-between" style={{ padding: '4px 10px', borderBottom: '1px solid var(--border-subtle)' }}>
        <span className="text-[var(--fs-sm)] font-semibold uppercase tracking-wider"
          data-waveform-channels={channels.length}
          style={{ color: 'var(--text-muted)' }}>
          {channels.length === 0 ? `${t('波形')} — ${t('没有命名连线')}` : t('波形')}
        </span>
        <span className="flex items-center gap-1">
          {/* R634：导出形——CSV＝迁移历史全量（值＝引擎原始位串，多位总线口前导零/x z 零丢失）；
              PNG＝面板画布现屏（含 dpr 分辨率）。空历史＝点了也只出表头，⛔ 藏按钮装没这功能。 */}
          <button type="button" onClick={() => downloadWaveText('waveform.csv', waveTransitionsToCsv(channels, histRef.current))}
            data-testid="wave-export-csv" title={t('导出波形 CSV（跳变序列・多位值保形）')}
            className="border-0 cursor-pointer px-2 py-0.5 rounded text-[var(--fs-sm)]"
            style={{ minHeight: 24, background: 'transparent', color: 'var(--text-muted)' }}>{t('CSV')}</button>
          <button type="button" onClick={() => { const c = canvasRef.current; if (c) downloadWavePng('waveform.png', c); }}
            data-testid="wave-export-png" title={t('导出波形图像（PNG・现屏）')}
            className="border-0 cursor-pointer px-2 py-0.5 rounded text-[var(--fs-sm)]"
            style={{ minHeight: 24, background: 'transparent', color: 'var(--text-muted)' }}>{t('PNG')}</button>
          <button type="button" onClick={onClose} data-testid="wave-close" title={t('关闭波形图')} aria-label={t('关闭波形图')}
            className="border-0 cursor-pointer px-2 py-0.5 rounded text-[var(--fs-md)]"
            style={{ minHeight: 24, background: 'transparent', color: 'var(--text-muted)' }}><X aria-hidden="true" size={14} /></button>
        </span>
      </div>
      <div ref={wrapRef} tabIndex={0} role="region" aria-label={t('波形通道')} style={{ overflowY: 'auto', padding: '2px 0' }}>
        <canvas ref={canvasRef} role="img"
          aria-label={channels.length === 0
            ? t('波形画布：没有命名连线可显示')
            : t('波形画布：{count} 条信号，显示最近 {ticks} 个周期', { count: channels.length, ticks: WINDOW_TICKS })} />
      </div>
    </div>
  );
}
