import { Undo2, Play, Pause, StepForward, RotateCcw, Redo2, RotateCw, Save, Cpu,
  FunctionSquare, Download, FileCode, Link2, SlidersHorizontal, AudioWaveform, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, type CSSProperties } from 'react';
import { settingsStore, type SandboxSettings } from '../store/settingsStore';
import { SIM_SPEED_MIN_MS, SIM_SPEED_MAX_MS, SIM_SPEED_STEP_MS, SIM_SPEED_FLIP_MS } from '../lib/simClock';   // R502-C：速度量纲共享表（35§2 两套量纲收口）
import { t } from '../i18n';   // i18n：中文原文即键（I18N_DESIGN §二）
import { imeComposing } from '../app/keyboardGuards';
import type { SandboxFile } from '../store/sandboxStore';

interface Props {
  /** UI-33/34：本格是否活动；undefined＝独立页/闸壳，照旧生效。 */
  active?: boolean;
  activeFile: SandboxFile | null;
  running: boolean;
  handlePlayPause: () => void;
  handleStep: () => void;
  handleReset: () => void;
  settings: SandboxSettings;
  waveOpen: boolean;
  setWaveOpen: React.Dispatch<React.SetStateAction<boolean>>;
  undo: () => void;
  canUndo: boolean;
  redo: () => void;
  canRedo: boolean;
  selCount: number;
  rotateSelection: (deg: number) => void;
  handleSave: () => void;
  savingGate: boolean;
  gateName: string;
  setGateName: (v: string) => void;
  handleSaveGate: () => void;
  setSavingGate: (v: boolean) => void;
  setGateError: (v: string | null) => void;
  setExprGenOpen: (v: boolean) => void;
  handleExportSvg: () => void;
  handleExportNetlist: () => void;
  handleExportDjs: (f: SandboxFile) => void;
  setFileBindingId: (v: string | null) => void;
  setIoOpen: React.Dispatch<React.SetStateAction<boolean>>;
  ioOpen: boolean;
  onRunDrc: () => void;
}

function SandboxToolbar({
  active = true,
  activeFile, running, handlePlayPause, handleStep, handleReset, settings, waveOpen, setWaveOpen,
  undo, canUndo, redo, canRedo, selCount, rotateSelection, handleSave, savingGate, gateName,
  setGateName, handleSaveGate, setSavingGate, setGateError, setExprGenOpen, handleExportSvg,
  handleExportNetlist, handleExportDjs, setFileBindingId, setIoOpen, ioOpen, onRunDrc,
}: Props) {
  // R667vl：自定义门保存框 Esc/× 收起后焦点掉回 body——还给「自定义门」入口钮。
  const gateButtonRef = useRef<HTMLButtonElement>(null);
  const cancelSaveGate = (): void => {
    setSavingGate(false);
    setGateName('');
    setGateError(null);
    const schedule = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (cb: FrameRequestCallback) => queueMicrotask(() => cb(performance.now()));
    schedule(() => gateButtonRef.current?.focus());
  };
  // R667vx：保存成功（父层关 savingGate）后输入框同样卸载——焦点若已落 body，还给「自定义门」入口。
  const wasSavingGateRef = useRef(false);
  useEffect(() => {
    if (savingGate) { wasSavingGateRef.current = true; return; }
    if (!wasSavingGateRef.current) return;
    wasSavingGateRef.current = false;
    queueMicrotask(() => {
      const ae = document.activeElement;
      if (ae && ae !== document.body && ae !== document.documentElement) return;
      gateButtonRef.current?.focus();
    });
  }, [savingGate]);
  // R823：title 承诺「单步（F7）」，沙盒工具条此前没有这颗键——补真臂，只在暂停态生效；
  // 输入框/文本域里不抢 F7。
  useEffect(() => {
    const onF7 = (e: KeyboardEvent) => {
      if (e.key !== 'F7' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      // R824：对话框/模态在上时 F7 归它——⛔ 在弹幕后偷偷推一拍仿真。
      if (el?.closest?.('[role="dialog"], [aria-modal="true"]')) return;
      if (!active) return;   // UI-34：非活动格 ⛔ 抢全窗口 F7（多格并挂时只让聚焦格走）
      if (running) return;
      // UI-34：本地监听独占这颗键（capture 阶段先于全局 canvas.simStep 键位），
      // 否则全局命令会再广播一次＝按一次走两拍。
      e.stopImmediatePropagation();
      e.preventDefault();
      handleStep();
    };
    window.addEventListener('keydown', onF7, true);
    return () => window.removeEventListener('keydown', onF7, true);
  }, [active, running, handleStep]);
  // R596／#34：窄段（真窗 480+坞开＝宿主 100 档）里 topbar 曾 wrap 成 665 高、钮被挤到
  // min-content＝「自定义门」竖排一字一行——改与 CanvasToolbar 同款家法：单行＋横向滚动，
  // 钮保固有宽（⛔ 挤瘪⛔ 藏功能，够不到＝滚得到）。sm 一颗兜住所有文本钮（dis 展开自 sm）。
  const sm: CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: 4, pointerEvents: 'auto',
    padding: '4px 8px', minHeight: 24, border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)',
    background: 'var(--surface)', color: 'var(--text)',
    fontSize: 'var(--fs-xs)', cursor: 'pointer', lineHeight: 1,
    whiteSpace: 'nowrap', flexShrink: 0,
  };
  const dis: CSSProperties = { ...sm, opacity: 0.45, cursor: 'not-allowed' };
  return (
    <div data-sandbox-topbar role="group" aria-label={t('画布')} style={{
      // R596 v2（v1 单行滚动形被 480+坞开 真窗否掉：dbg 独占可视把六钮推进滚动深处，
      // 且 1920+坞开 尾部两颗进滚动＝高档⛔ 逐字回归）。真形＝wrap 留着（1920 两行全显＝
      // 修前同款），钮⛔ 被挤竖排（sm 的 nowrap+shrink:0），debug-bar 内部自包（窄段不溢出），
      // 行数失控由 max-height 帽＋纵向滚兜住（480+坞开 实测 6 行 212→帽内可达）。
      display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', flexShrink: 0,
      maxHeight: 132, overflowY: 'auto', overflowX: 'auto',
      padding: '6px 8px', background: 'var(--surface)',
      borderBottom: '1px solid var(--border)',
    }}>
      <div data-sandbox-debug-bar style={{
        // R596 v2：dbg 保固有宽（dock2 实测 shrink 形被 64px 现场压到 w42⇒滑条 90px 切掉、
        // 内部 wrap 出 h174 顶爆帽）——超宽部分交给 topbar 的横向滚动（可达性优先）。
        display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0, whiteSpace: 'nowrap',
        padding: '4px 10px', background: 'var(--surface)',
        border: '1px solid var(--border)', borderRadius: 'var(--radius-md)',
      }}>
        <button type="button"
          onClick={handlePlayPause}
          data-testid="sim-toggle"
          data-running={running ? 'true' : 'false'}
          title={t('运行 / 暂停仿真')}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 5,
            padding: '4px 10px', minHeight: 24, border: '1px solid var(--border)',
            borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: 'var(--fs-sm)', fontWeight: 600,
            background: running ? 'var(--surface-hover)' : 'var(--success)',
            color: running ? 'var(--text-secondary)' : 'var(--vscode-button-foreground, #fff)',
          }}
        >{running ? <><Pause aria-hidden="true" size={13} /> {t('暂停')}</> : <><Play aria-hidden="true" size={13} /> {t('运行')}</>}</button>
        <button type="button"
          onClick={() => { if (!running) handleStep(); }}
          aria-disabled={running || undefined}
          data-testid="sim-step"
          aria-keyshortcuts="F7"
          title={running ? t('先暂停才能单步') : t('单步执行一个增量周期（F7）')}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 4,
            padding: '4px 10px', minHeight: 24, border: '1px solid var(--accent)',
            borderRadius: 'var(--radius-sm)', cursor: running ? 'not-allowed' : 'pointer',
            background: running ? 'transparent' : 'var(--accent)',
            color: running ? 'var(--text-muted)' : 'var(--vscode-button-foreground, #fff)',
            fontSize: 'var(--fs-xs)', fontWeight: 600,
            opacity: running ? 0.45 : 1,
          }}
        ><StepForward aria-hidden="true" size={13} /> {t('单步')}</button>
        <button type="button"
          onClick={handleReset}
          data-testid="sim-reset"
          aria-label={t('复位仿真')}
          title={t('复位仿真')}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 4,
            padding: '4px 9px', minHeight: 24, border: '1px solid var(--border)',
            borderRadius: 'var(--radius-sm)', cursor: 'pointer',
            background: 'transparent', color: 'var(--text)',
          }}
        ><RotateCcw aria-hidden="true" size={13} /></button>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)' }}>
          {t('速度')}
          {/* R502-C：量纲进 simClock 共享表（与编译模式同一投影，翻转域右滑更快）；
              滑条 min/max 是 r44[14]/r62 的锚点 */}
          <input
            data-testid="sim-speed"
            type="range" min={SIM_SPEED_MIN_MS} max={SIM_SPEED_MAX_MS} step={SIM_SPEED_STEP_MS}
            value={SIM_SPEED_FLIP_MS - settings.simSpeedMs}
            aria-valuetext={`${settings.simSpeedMs} ms`}
            aria-label={t('仿真速度')}
            onChange={(e) => settingsStore.setSandboxSettings({ simSpeedMs: SIM_SPEED_FLIP_MS - Number(e.target.value) })}
            style={{ width: 90, accentColor: 'var(--accent)', cursor: 'pointer' }}
          />
          <span style={{ minWidth: 46, color: 'var(--text)' }}>{settings.simSpeedMs} ms</span>
        </label>
        <button type="button"
          onClick={() => setWaveOpen(w => !w)}
          data-testid="wave-toggle"
          aria-pressed={waveOpen}
          title={t('波形监视器：实时查看连线电平时序')}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 5,
            padding: '4px 10px', minHeight: 24, border: '1px solid var(--border)',
            borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: 'var(--fs-sm)', fontWeight: 600,
            background: waveOpen ? 'var(--accent)' : 'transparent',
            color: waveOpen ? 'var(--vscode-button-foreground, #fff)' : 'var(--text)',
          }}
        ><AudioWaveform aria-hidden="true" size={13} /> {t('波形')}</button>
      </div>
      <button type="button" onClick={() => { if (canUndo) undo(); }} aria-disabled={!canUndo || undefined} aria-label={t('撤销')} aria-keyshortcuts="Control+Z" title={t('撤销 (Ctrl+Z)')} style={canUndo ? sm : dis}><Undo2 aria-hidden="true" size={13} /></button>
      <button type="button" onClick={() => { if (canRedo) redo(); }} aria-disabled={!canRedo || undefined} aria-label={t('重做')} aria-keyshortcuts="Control+Shift+Z" title={t('重做 (Ctrl+Shift+Z)')} style={canRedo ? sm : dis}><Redo2 aria-hidden="true" size={13} /></button>
      <button type="button" onClick={() => { if (selCount) rotateSelection(90); }} aria-disabled={!selCount || undefined} aria-label={t('旋转 90°')} aria-keyshortcuts="Control+R" title={t('旋转 90° (Ctrl+R)')} style={selCount ? sm : dis}><RotateCw aria-hidden="true" size={13} /></button>
      <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
      <button type="button" onClick={() => { if (activeFile) handleSave(); }} aria-disabled={!activeFile || undefined} data-testid="save-file" aria-keyshortcuts="Control+S" title={t('保存当前沙盒文件 (Ctrl+S)')} style={activeFile ? sm : dis}><Save aria-hidden="true" size={13} />{t('保存')}</button>
      {savingGate ? (
        <>
          <input autoFocus value={gateName} onChange={(e) => setGateName(e.target.value)}
            onKeyDown={(e) => { if (imeComposing(e.nativeEvent)) return; if (e.key === 'Enter') handleSaveGate(); if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelSaveGate(); } }}
            placeholder={t('自定义门名称')}
            aria-label={t('自定义门名称')}
            data-testid="gate-name-input"
            style={{ width: 110, flexShrink: 0, padding: '3px 6px', fontSize: 'var(--fs-xs)', background: 'var(--surface)',
              color: 'var(--text)', border: '1px solid var(--border-subtle)', borderRadius: 3 }} />
          <button type="button" onClick={handleSaveGate} data-testid="confirm-save-gate" title={t('确认保存为自定义门')} style={sm}>{t('确定')}</button>
          <button type="button" onClick={cancelSaveGate} aria-label={t('取消保存自定义门')} title={t('取消')} style={sm}>×</button>
        </>
      ) : (
        <button type="button" ref={gateButtonRef} onClick={() => { if (activeFile) setSavingGate(true); }} aria-disabled={!activeFile || undefined} data-testid="save-as-gate" title={t('将当前电路保存为自定义门')} style={activeFile ? sm : dis}><Cpu aria-hidden="true" size={13} />{t('自定义门')}</button>
      )}
      <button type="button" onClick={() => { if (activeFile) setExprGenOpen(true); }} aria-disabled={!activeFile || undefined} data-testid="expr-gen" title={t('输入布尔表达式自动生成电路图（a & b | !c）')} style={activeFile ? sm : dis}><FunctionSquare aria-hidden="true" size={13} />{t('表达式生成')}</button>
      <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
      <button type="button" onClick={() => { if (activeFile) handleExportSvg(); }} aria-disabled={!activeFile || undefined} data-testid="export-svg" title={t('导出 SVG')} style={activeFile ? sm : dis}><Download aria-hidden="true" size={13} />SVG</button>
      <button type="button" onClick={() => { if (activeFile) handleExportNetlist(); }} aria-disabled={!activeFile || undefined} data-testid="export-netlist" title={t('导出综合网表（.v）：门/触发器/常量转结构化网表代码')} style={activeFile ? sm : dis}><FileCode aria-hidden="true" size={13} />{t('综合网表')}</button>
      <button type="button" onClick={() => { if (activeFile) handleExportDjs(activeFile); }} aria-disabled={!activeFile || undefined} data-testid="export-djs" title={t('导出电路文档（.djs）：含引用的部件定义——与编译模式工具栏的「电路 JSON（.json）」（电路数据快照）是两种产物')} style={activeFile ? sm : dis}><Download aria-hidden="true" size={13} />JSON</button>
      <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
      {/* 部件绑定（R100）：doc 模式也显示——绑定写回伪 activeFile + doc.onBind
          （DocApp 会话 Map），部件候选走 gateSystem partFileSource（见对话框接线处） */}
      <button type="button" onClick={() => { if (activeFile && activeFile.kind !== 'gate') setFileBindingId(activeFile.id); }} data-sandbox-bindings aria-disabled={!activeFile || activeFile.kind === 'gate' || undefined}
        title={t('部件绑定：给当前文件里的子电路实例选择部件定义文件')}         style={activeFile && activeFile.kind !== 'gate' ? sm : dis}><Link2 aria-hidden="true" size={13} />{t('部件绑定')}</button>
      <button type="button" onClick={() => { if (activeFile) onRunDrc(); }} data-sandbox-drc-run aria-disabled={!activeFile || undefined}
        title={t('运行设计规则检查（DRC）：检查非法连线并高亮')}
        style={activeFile ? sm : dis}><ShieldCheck aria-hidden="true" size={13} />{t('运行 DRC')}</button>
      <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
      {/* 输入 / 输出统计与交互：与编译模式的「输入」面板同一颗组件（输出段只读） */}
      <button type="button" onClick={() => setIoOpen((v) => !v)} data-sandbox-io
        aria-pressed={ioOpen}
        title={t('输入 / 输出面板：列出画布上全部输入（可点击切换）与输出（只读）')}
        style={ioOpen ? { ...sm, borderColor: 'var(--accent)', color: 'var(--link)' } : sm}>
        <SlidersHorizontal aria-hidden="true" size={13} />{t('输入 / 输出')}
      </button>
    </div>
  );
}

export default SandboxToolbar;
