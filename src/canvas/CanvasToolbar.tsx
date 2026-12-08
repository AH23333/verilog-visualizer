// 画布工具条 —— App.tsx L1245-1361 仿真控制组的残体（TabBar 退役后浮在画布上方）。
// 组成：运行/暂停合并按钮、单步、速度滑条、波形开关、输入面板开关、
// 「复制到沙盒」、「导出」下拉（SVG / 电路 JSON / 网表，落盘走 host.saveExportFile）。
// 样式照旧全部走 CSS 变量（与旧 TabBar leftSlot 同一套令牌）。
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../i18n';   // i18n：中文原文即键（I18N_DESIGN §二）
import { claimEsc, escBelongsTo, releaseEsc } from '../app/keyboardGuards';
import { SIM_SPEED_MIN_MS, SIM_SPEED_MAX_MS, SIM_SPEED_STEP_MS, SIM_SPEED_FLIP_MS } from '../lib/simClock';   // R502-C：速度量纲共享表（35§2 两套量纲收口）
import { Play, Pause, StepForward, AudioWaveform, SlidersHorizontal, Copy, Download, ChevronDown, RefreshCw } from 'lucide-react';

interface Props {
  /** UI-34：本格是否活动（壳内多格并存；非活动格 ⛔ 抢全窗口 F7）。undefined＝独立页/旧宿主，照旧生效。 */
  active?: boolean;
  simPaused: boolean;
  speedMs: number;
  debugTick: number;
  onTogglePause: () => void;
  onStepOnce: () => void;
  onSpeedChange: (ms: number) => void;
  waveOpen: boolean;
  inputsOpen: boolean;
  onToggleWave: () => void;
  onToggleInputs: () => void;
  onCopyToSandbox: () => void;
  onExportSvg: () => void;
  onExportJson: () => void;
  onExportNetlist: () => void;
  /** R164 桌面壳自取源那一支才给（宿主⛔ 推 compile 的壳里，重编只能由画布发起）；不给＝这颗按钮不出现 */
  onRecompile?: () => void;
  /** 正在编译哪份源码（上屏给用户确认"这张图来自哪颗文件"） */
  sourceName?: string;
  /** R911：右上角另有悬浮钮时给工具条右端留出的净空（px）；不传＝原来的贴边 8px */
  reserveRight?: number;
  /** R935：左上角「‹ 首页」浮标占位（px）；不传＝贴边 8px */
  reserveLeft?: number;
}

export default function CanvasToolbar({
  active = true,
  simPaused, speedMs, debugTick, onTogglePause, onStepOnce, onSpeedChange,
  waveOpen, inputsOpen, onToggleWave, onToggleInputs,
  onCopyToSandbox, onExportSvg, onExportJson, onExportNetlist,
  onRecompile, sourceName,
  reserveRight = 0,
  reserveLeft = 0,
}: Props) {
  const [exportOpen, setExportOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const exportBoxRef = useRef<HTMLDivElement>(null);
  const exportButtonRef = useRef<HTMLButtonElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const exportEscId = useId();
  // R667fx（真窗抓到的裁切）：菜单原来挂在工具条盒里，工具条 overflowY:hidden 只为窄窗横滚；
  //  结果是下拉只剩第一项可见（DOM 三项都在、键盘也走得到，肉眼却被工具栏裁掉）。改挂 body 的
  //  fixed 浮层——横滚/缩放时按按钮实测矩形重新落位，不靠 overflow 放行。
  const [exportPos, setExportPos] = useState<{ left: number; top: number } | null>(null);
  // R667w：工具条按钮不许换行/被挤扁；窄窗由容器横向滚动兜底。
  const FIT = { whiteSpace: 'nowrap', flexShrink: 0, minHeight: 24 } as const;

  // R937：R667w 的「横向滚动兜底」只在触控板/Shift+滚轮上成立——滚动条被全局藏掉，
  // 鼠标纵向滚轮落在工具条上不横滚，320/280 档后半段（暂停/波形/输入/导出）鼠路不可达。
  // 与标题栏 R920 同款：仅确有横溢且纵向滚轮为主时，把 deltaY 翻译成 scrollLeft。
  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent): void => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const before = el.scrollLeft;
      el.scrollLeft = before + e.deltaY;
      if (el.scrollLeft !== before) e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // 点外部收起导出下拉；Esc 同收（R500，44 号档 P2-13——旧形只有点外部一条收路）
  useEffect(() => {
    if (!exportOpen) return;
    // R667vh：导出菜单也进全场 Esc 台账——旧形 window 冒泡只判键：命令面板/快速输入后开时，
    // 一颗 Esc 会连坐把导出菜单关掉（还把焦点抢回导出钮）。
    claimEsc(exportEscId);
    const onDown = (e: MouseEvent) => {
      const node = e.target as Node;
      if (!exportBoxRef.current?.contains(node) && !exportMenuRef.current?.contains(node)) setExportOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !escBelongsTo(exportEscId)) return;
      e.preventDefault();
      e.stopPropagation();
      setExportOpen(false);
      exportButtonRef.current?.focus();
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      releaseEsc(exportEscId);
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [exportOpen, exportEscId]);

  // R823：title 一直承诺「单步（F7）」，独立画布却没有这颗键——补真臂，且只在暂停态生效
  // （与「先暂停才能单步」同口径）；输入框/文本域里不抢 F7。
  useEffect(() => {
    const onF7 = (e: KeyboardEvent) => {
      if (e.key !== 'F7' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      // R824：对话框/模态在上时 F7 归它——⛔ 在弹幕后偷偷推一拍仿真。
      if (el?.closest?.('[role="dialog"], [aria-modal="true"]')) return;
      if (active === false) return;
      if (!simPaused) return;
      // UI-34：本地监听独占这颗键（capture 阶段先于全局 canvas.simStep 键位），
      // 否则全局命令会把同一拍再广播一次＝按一次走两拍。
      e.stopImmediatePropagation();
      e.preventDefault();
      onStepOnce();
    };
    window.addEventListener('keydown', onF7, true);
    return () => window.removeEventListener('keydown', onF7, true);
  }, [active, simPaused, onStepOnce]);

  useEffect(() => {
    if (!exportOpen) { setExportPos(null); return; }
    const place = () => {
      const r = exportButtonRef.current?.getBoundingClientRect();
      if (!r) return;
      const width = 176;   // 菜单 minWidth 160 ＋ 左右内边距/边框余量
      const height = 100;
      setExportPos({
        left: Math.max(8, Math.min(r.left, window.innerWidth - width)),
        top: Math.max(8, Math.min(r.bottom + 4, window.innerHeight - height)),
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [exportOpen]);

  useEffect(() => {
    if (!exportOpen) return;
    const id = requestAnimationFrame(() => {
      exportMenuRef.current?.querySelector<HTMLButtonElement>('.canvas-export-item')?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [exportOpen]);

  return (
    <div
      ref={barRef}
      style={{
        position: 'absolute', top: 8, left: 8 + reserveLeft, right: 8 + reserveRight, zIndex: 20,
        display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'nowrap', overflowX: 'auto', overflowY: 'hidden', flexShrink: 0,
        padding: '4px 10px', background: 'var(--surface)',
        border: '1px solid var(--border)', borderRadius: 'var(--radius-md)',
        boxShadow: '0 2px 8px var(--vscode-widget-shadow, rgba(0,0,0,0.18))',
      }}
      data-canvas-toolbar=""
      role="group"
      aria-label={t('画布')}
    >
      {/* R164：桌面壳里画布是自取源的（?src= 那份 .v），改完源码只能由画布重新读一遍——
          ⛔ 让用户"刷新窗口/重开应用"（那是把程序的活推给用户做），就地给一颗按钮。 */}
      {onRecompile && (
        <>
          <button type="button"
            onClick={onRecompile}
            data-testid="source-recompile"
            title={t('重新读取并编译这份源码（在别的编辑器里改完就按这颗）')}
            style={{
              ...FIT,
              display: 'inline-flex', alignItems: 'center', gap: 5,
              padding: '4px 8px', border: '1px solid var(--accent)',
              borderRadius: 'var(--radius-sm)', cursor: 'pointer',
              background: 'var(--vscode-button-background, #4f46e5)',
              color: 'var(--vscode-button-foreground, #fff)',
              fontSize: 'var(--fs-sm)', fontWeight: 600,
            }}
          ><RefreshCw aria-hidden="true" size={13} /> {t('重新编译')}</button>
          {sourceName && (
            <span
              data-testid="source-name"
              title={sourceName}
              style={{
                ...FIT,
                maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)',
              }}
            >{sourceName}</span>
          )}
          <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
        </>
      )}
      {/* R103：运行/暂停合并——运行时显示「暂停」，暂停时显示「继续/运行」，单态按钮 */}
      <button type="button"
        onClick={onTogglePause}
        data-testid="sim-pause-toggle"
        title={simPaused ? t('继续运行') : t('暂停仿真（定格当前波形）')}
        style={{
          ...FIT,
          display: 'inline-flex', alignItems: 'center', gap: 5,
          padding: '4px 8px', border: '1px solid var(--border)',
          borderRadius: 'var(--radius-sm)', cursor: 'pointer',
          background: simPaused ? 'var(--success)' : 'var(--vscode-button-secondaryBackground, var(--surface-hover))',
          color: simPaused ? 'var(--vscode-button-foreground, #fff)' : 'var(--vscode-button-secondaryForeground, var(--text))',
          fontWeight: 600, fontSize: 'var(--fs-sm)',
        }}
      >{simPaused ? <><Play aria-hidden="true" size={13} /> {t('运行')}</> : <><Pause aria-hidden="true" size={13} /> {t('暂停')}</>}</button>
      <button type="button"
        onClick={() => { if (simPaused) onStepOnce(); }}
        aria-disabled={!simPaused || undefined}
        data-testid="sim-step"
        aria-keyshortcuts="F7"
        title={simPaused ? t('单步执行一个增量周期（F7）') : t('先暂停才能单步')}
        style={{
          ...FIT,
          display: 'inline-flex', alignItems: 'center', gap: 4,
          padding: '4px 8px', border: '1px solid var(--accent)',
          borderRadius: 'var(--radius-sm)', cursor: simPaused ? 'pointer' : 'not-allowed',
          background: simPaused ? 'var(--vscode-button-background, #4f46e5)' : 'transparent',
          color: simPaused ? 'var(--vscode-button-foreground, #fff)' : 'var(--text-muted)',
          fontSize: 'var(--fs-xs)', fontWeight: 600,
          opacity: simPaused ? 1 : 0.4,
        }}
      ><StepForward aria-hidden="true" size={13} /> {t('单步')}</button>
      {simPaused && debugTick > 0 && (
        <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--link)', fontWeight: 600, padding: '0 4px' }}>
          tick={debugTick}
        </span>
      )}
      <label style={{ ...FIT, display: 'flex', alignItems: 'center', gap: 5, fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)' }}>
        {t('速度')}
        {/* R502-C：5–200ms／5ms 量化＝沙盒同一张表（simClock 共享量纲，翻转域右滑更快）；
            旧形 0.01 步快度归一产出任意整数 ms＝同一设置两套精度（35§2） */}
        <input
          type="range" min={SIM_SPEED_MIN_MS} max={SIM_SPEED_MAX_MS} step={SIM_SPEED_STEP_MS}
          value={SIM_SPEED_FLIP_MS - speedMs}
          aria-valuetext={`${speedMs} ms`}
          aria-label={t('仿真速度')}
          onChange={(e) => {
            onSpeedChange(SIM_SPEED_FLIP_MS - Number(e.target.value));
          }}
          style={{ width: 90, accentColor: 'var(--accent)', cursor: 'pointer' }}
        />
        <span style={{ minWidth: 46, color: 'var(--text)' }}>{speedMs} ms</span>
      </label>
      <button type="button"
        onClick={onToggleWave}
        data-testid="wave-toggle"
        aria-pressed={waveOpen}
        title={t('切换命名信号的实时波形')}
        style={{
          ...FIT,
          display: 'inline-flex', alignItems: 'center', gap: 5,
          padding: '4px 8px', border: '1px solid var(--border)',
          borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: 'var(--fs-sm)', fontWeight: 600,
          background: waveOpen ? 'var(--vscode-button-background, #4f46e5)' : 'transparent',
          color: waveOpen ? 'var(--vscode-button-foreground, #fff)' : 'var(--text)',
        }}
      ><AudioWaveform aria-hidden="true" size={13} /> {t('波形')}</button>
      <button type="button"
        onClick={onToggleInputs}
        data-testid="io-panel-toggle"
        aria-pressed={inputsOpen}
        title={t('切换输入开关面板')}
        style={{
          ...FIT,
          display: 'inline-flex', alignItems: 'center', gap: 5,
          padding: '4px 8px', border: '1px solid var(--border)',
          borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: 'var(--fs-sm)', fontWeight: 600,
          background: inputsOpen ? 'var(--vscode-button-background, #4f46e5)' : 'transparent',
          color: inputsOpen ? 'var(--vscode-button-foreground, #fff)' : 'var(--text)',
        }}
      ><SlidersHorizontal aria-hidden="true" size={13} /> {t('输入')}</button>
      <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
      <button type="button"
        onClick={onCopyToSandbox}
        data-testid="copy-sandbox"
        title={t('把当前电路落成工作区里的一颗新 .djs，进行自由二次编辑')}
        style={{
          ...FIT,
          display: 'inline-flex', alignItems: 'center', gap: 6,
          padding: '4px 8px', border: '1px solid var(--border)',
          borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: 'var(--fs-sm)',
          background: 'var(--surface)', color: 'var(--text)',
        }}
      ><Copy aria-hidden="true" size={13} /> {t('复制到沙盒')}</button>
      <div ref={exportBoxRef} style={{ position: 'relative' }}>
        <button type="button"
          ref={exportButtonRef}
          onClick={() => setExportOpen((v) => !v)}
          data-tool="export"
          aria-haspopup="menu"
          aria-expanded={exportOpen}
          aria-controls={exportOpen ? 'vv-canvas-export-menu' : undefined}
          title={t('导出当前电路')}
          style={{
            ...FIT,
            display: 'inline-flex', alignItems: 'center', gap: 4,
            padding: '4px 8px', border: '1px solid var(--border)',
            borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: 'var(--fs-sm)',
            background: 'var(--surface)', color: 'var(--text)',
          }}
        ><Download aria-hidden="true" size={13} /> {t('导出')} <ChevronDown aria-hidden="true" size={12} /></button>
        {exportOpen && exportPos && createPortal(
          <div ref={exportMenuRef} id="vv-canvas-export-menu" role="menu" aria-label={t('导出当前电路')}
            onKeyDown={(e) => {
              const items = Array.from(exportMenuRef.current?.querySelectorAll<HTMLButtonElement>('.canvas-export-item') ?? []);
              const idx = items.indexOf(document.activeElement as HTMLButtonElement);
              if (e.key === 'ArrowDown') { e.preventDefault(); items[(idx + 1) % items.length]?.focus(); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); items[(idx - 1 + items.length) % items.length]?.focus(); }
              else if (e.key === 'Home') { e.preventDefault(); items[0]?.focus(); }
              else if (e.key === 'End') { e.preventDefault(); items[items.length - 1]?.focus(); }
              else if (e.key === 'Tab') { setExportOpen(false); exportButtonRef.current?.focus(); }
            }}
            style={{
              position: 'fixed', top: exportPos.top, left: exportPos.left, zIndex: 1000,
              minWidth: 160, background: 'var(--surface)', border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)', padding: 4, boxShadow: '0 6px 18px var(--vscode-widget-shadow, rgba(0,0,0,.28))',
            }}>
            {[
              { label: t('SVG 图片'), action: onExportSvg },
              { label: t('电路 JSON（.json）'), action: onExportJson, title: t('导出电路数据快照（.json）——与沙盒工具栏的「JSON」导出（电路文档 .djs，含引用的部件定义）是两种产物') },
              { label: t('综合网表（.v）'), action: onExportNetlist },
            ].map((it) => (
              <button key={it.label} type="button" role="menuitem" onClick={() => { setExportOpen(false); it.action(); requestAnimationFrame(() => exportButtonRef.current?.focus()); }}
                title={it.title}
                className="canvas-export-item"
                style={{
                  display: 'block', width: '100%', textAlign: 'left', padding: '5px 10px', minHeight: 24,
                  border: 'none', borderRadius: 'var(--radius-sm)', cursor: 'pointer',
                  color: 'var(--text)', fontSize: 'var(--fs-sm)',
                  whiteSpace: 'nowrap',
                }}
              >{it.label}</button>
            ))}
          </div>,
          exportButtonRef.current?.closest('[role="main"], [role="region"]') ?? document.body,
        )}
      </div>
    </div>
  );
}

