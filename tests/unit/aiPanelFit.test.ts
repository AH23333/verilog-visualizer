/**
 * R594／#15① 矮窗里 AI 坞的竖向账（`src/app/aiPanelFit.ts`・纯函数表 ＋ `AIPanel.tsx` 接线钉）。
 *
 * A＝表测：每档都对着真窗读数写（正本 `.tmpbuild/r594-probe5.log`＝逐块高、`.tmpbuild/r594-probe4.log`＝越界名册）：
 *   `1440×300` ⇒ 坞 207／头 45／状态行 86／thread root 被压到 31／composer（FORM）135・底 340
 *   ⇒ 固定链 300 ＞ 坞 207，四块全 `flex:'0 0 auto'`＝⛔ 一颗肯让 ⇒ 发送钮越出坞底 62px、越出视口 40px
 *     并被 `.ide-ai-dock{overflow:hidden}` 切掉（`docSH==innerHeight`＝连页面滚动都没有）。
 *   `1280×420`（坞 327）实测 out=[]＝不越界 ⇒ 触发线 300 落在两档实测之间。
 * B＝接线钉：⛔ DOM（jsdom 量不出 dockview 的真实分账，那归台架）。
 * C＝反向钉：⛔ 借「压高度」偷偷删入口、⛔ 用 !important 硬压 inline。横向那颗 R619 已拍已落
 *   （`fitAiDockWidth` 三段钳制＝本档 W/X 系，用户 2026-11-29 授权批）。
 *
 * ⛔ 写成 `.tsx`：`vitest.config.ts:20` 的 include 只列 `*.test.ts` / `*.test.mjs`（R590 踩过）。
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  AI_PANEL_COMPACT_CHAIN,
  AI_PANEL_COMPACT_H,
  AI_PANEL_COMPACT_W,
  AI_PANEL_FULL_SCROLL_H,
  AI_PANEL_THREAD_MIN,
  AI_DOCK_FLOOR_W,
  fitAiPanelCompactW,
  fitAiPanelVertical,
  fitAiDockWidth,
} from '../../src/app/aiPanelFit';

const ROOT = resolve(__dirname, '../..');
const panel = readFileSync(resolve(ROOT, 'src/app/AIPanel.tsx'), 'utf8');
const fitSrc = readFileSync(resolve(ROOT, 'src/app/aiPanelFit.ts'), 'utf8');

/** 取锚点所在行（可多带 span 行）——⛔ 拿 `indexOf(')')` 当取行算法（同行内就截了，R593 自伤过）。 */
const lineOf = (src: string, needle: string, span = 0): string => {
  const i = src.indexOf(needle);
  expect(i, `锚不在册：${needle}`).toBeGreaterThan(-1);
  const s = src.lastIndexOf('\n', i) + 1;
  let e = src.indexOf('\n', i);
  for (let k = 0; k < span && e >= 0; k++) {
    const nx = src.indexOf('\n', e + 1);
    if (nx < 0) break;
    e = nx;
  }
  return src.slice(s, e < 0 ? src.length : e);
};

describe('R594 A・fitAiPanelVertical 表（对着真窗逐颗复算）', () => {
  it('A1 量不到＝按高窗原样（首帧⛔ 闪窄态——排在判据之前）', () => {
    for (const h of [0, -1, Number.NaN]) {
      const f = fitAiPanelVertical(h);
      expect(f.compact, `h=${h}`).toBe(false);
      expect(f.rootScroll, `h=${h}`).toBe(false);
      expect(f.threadMinHeight, `h=${h}`).toBe(0);
      expect(f.statusMaxHeight, `h=${h}`).toBe(0);
    }
  });

  it('A2 高窗逐字＝改前字面（宽窗／高窗⛔ 视觉回归）', () => {
    for (const h of [1152, 700, 420, 327, AI_PANEL_COMPACT_H + 1]) {
      const f = fitAiPanelVertical(h);
      expect(f.compact, `h=${h}`).toBe(false);
      expect(f.headerPadding, `h=${h}`).toBe('8px 12px 6px');
      expect(f.composerPadding, `h=${h}`).toBe('8px');
      expect(f.auxPadding, `h=${h}`).toBe('7px 12px');
      expect(f.auxMarginTop, `h=${h}`).toBe(12);
    }
  });

  it('A3 触发线两侧各钉一颗（300 compact・301 full——线取在真窗两档实测之间）', () => {
    expect(AI_PANEL_COMPACT_H).toBe(300);
    expect(fitAiPanelVertical(300).compact).toBe(true);
    expect(fitAiPanelVertical(301).compact).toBe(false);
  });

  it('A4 矮窗＝四块一起让位（⛔ 只压一颗就收工：链 300 对坞 207 差 93，一颗压不动）', () => {
    const f = fitAiPanelVertical(207);
    expect(f.compact).toBe(true);
    expect(f.headerPadding).toBe('3px 12px 2px');
    expect(f.statusMaxHeight).toBe(44);
    expect(f.composerPadding).toBe('4px 8px');
    expect(f.auxPadding).toBe('3px 12px');
    expect(f.auxMarginTop).toBe(6);
    expect(f.threadMinHeight).toBe(AI_PANEL_THREAD_MIN);
  });

  it('A5 兜底滚动只在压完仍装不下那段开（链两侧各钉一颗）', () => {
    // 链的四颗数＝修后真窗读数（header 36・status 44・thread 132・钮 25），⛔ 在这里再抄一份孤数。
    expect(AI_PANEL_COMPACT_CHAIN).toBe(36 + 44 + AI_PANEL_THREAD_MIN + 25);
    expect(fitAiPanelVertical(AI_PANEL_COMPACT_CHAIN).rootScroll).toBe(false);
    expect(fitAiPanelVertical(AI_PANEL_COMPACT_CHAIN - 1).rootScroll).toBe(true);
    expect(fitAiPanelVertical(207).rootScroll).toBe(true);   // 真窗那档＝必须可滚才可达
    expect(fitAiPanelVertical(260).rootScroll).toBe(false);  // 压完装得下＝⛔ 白上滚动条
  });

  it('A5b 全档矮窗兜底：367 可滚、420 交回高窗（c644 真窗那档）', () => {
    expect(AI_PANEL_FULL_SCROLL_H).toBe(420);
    expect(fitAiPanelVertical(367).compact).toBe(false);
    expect(fitAiPanelVertical(367).rootScroll).toBe(true);
    expect(fitAiPanelVertical(419).rootScroll).toBe(true);
    expect(fitAiPanelVertical(420).rootScroll).toBe(false);
    expect(fitAiPanelVertical(700).rootScroll).toBe(false);
  });

  it('A6 thread 地板只有一颗主人（⛔ 抄成两个孤数）', () => {
    expect(AI_PANEL_THREAD_MIN).toBe(132);
    const hits = fitSrc.split('\n').filter((l) => /(^|[^\w])132([^\w]|$)/.test(l) && !l.trim().startsWith('*') && !l.trim().startsWith('/'));
    expect(hits.length, `132 的行数=${hits.length}：${hits.join(' | ')}`).toBe(1);
  });

  it('A7 竖向专用：fitAiPanelVertical 段⛔ 掺横向判据（横向那颗＝R619 已拍另立 fitAiDockWidth，两账⛔ 互染）', () => {
    expect(fitAiPanelVertical.length).toBe(1);
    const verticalOnly = fitSrc.slice(0, fitSrc.indexOf('R619／#33 二段'));
    expect(verticalOnly).not.toBe(fitSrc);
    expect(verticalOnly).not.toMatch(/innerWidth|viewportW|\biw\b|sideWidth/);
  });
});

describe('R594 B・AIPanel 接线（现读＋下发，⛔ 拿常量猜）', () => {
  it('B1 坞高现读：ref＋ResizeObserver＋resize（带摘）＋同值不回写', () => {
    expect(panel).toContain('const panelBoxRef = useRef<HTMLDivElement | null>(null);');
    expect(panel).toContain('new ResizeObserver(read)');
    expect(panel).toContain('window.addEventListener(');
    expect(panel).toContain('ro?.disconnect();');
    expect(lineOf(panel, 'setDockH((v) =>')).toContain('Math.abs(v - h) > 1');
  });

  it('B2 交回的每颗数都被消费（⛔ 算完不用＝假修）', () => {
    expect(panel).toContain('const vfit = fitAiPanelVertical(dockH, dockW);');
    expect(panel).toContain('padding: vfit.headerPadding');
    expect(panel).toContain("['--ai-status-cap' as string]");
    expect(panel).toContain("['--ai-thread-min' as string]");
    expect(panel).toContain("['--ai-composer-pad' as string]");
    expect(panel).toContain("['--ai-aux-pad' as string]");
    expect(panel).toContain("['--ai-aux-mt' as string]");
    expect(lineOf(panel, 'overflowY: vfit.rootScroll')).toContain("vfit.rootScroll ? 'auto' : 'visible'");
  });

  it('B3 var 的 fallback＝改前字面（高窗那一路⛔ 变），且子块各自吃 var', () => {
    expect(panel).toContain("maxHeight: 'var(--ai-status-cap, none)'");
    expect(panel).toContain("minHeight: 'var(--ai-thread-min, 0)'");
    expect(panel).toContain("padding: 'var(--ai-composer-pad, 8px)'");
    expect(panel).toContain("padding: 'var(--ai-aux-pad, 7px 12px)'");
    expect(panel).toContain("marginTop: 'var(--ai-aux-mt, 12px)'");
  });

  it('B4｜档位上屏：这拍走了哪档，台架可现读（⛔ 只信注释）', () => {
    expect(lineOf(panel, 'data-workbench-ai-compact=')).toContain("vfit.compact ? '1' : '0'");
  });

  it('B5 ⛔ !important 压 inline（本批走 var，靠 !important＝下一位看不见原因）', () => {
    expect(panel).not.toMatch(/--ai-(status-cap|thread-min|composer-pad|aux-pad|aux-mt)[^)]*\)\s*!important/);
  });
});

describe('R594 C・反向（入口不减・锚名不动）', () => {
  it('C1 让位⛔ 删入口：面板锚在 AIPanel、composer 锚在 AgentComposerControls，两档都在册', () => {
    const controls = readFileSync(resolve(ROOT, 'src/app/AgentComposerControls.tsx'), 'utf8');
    for (const anchor of [
      'data-workbench-open-canvas',
      'data-workbench-ai-status',
      'data-workbench-ai-header',
      'data-workbench-ai-panel',
      'data-workbench-ai-send',        // AIPanel.tsx:1255（ComposerRow 里那颗，⛔ 归到 controls 档）
    ]) {
      expect(panel, `面板锚不在册：${anchor}`).toContain(anchor);
    }
    for (const anchor of ['data-workbench-ai-composer-controls', 'data-workbench-ai-manage-models', 'data-workbench-ai-model-picker']) {
      expect(controls, `composer 锚不在册：${anchor}`).toContain(anchor);
    }
  });

  it('C2 compact 只改尺寸，⛔ 参与「画不画」（让位不等于删脸）', () => {
    expect(panel).not.toMatch(/vfit\.compact\s*&&/);
    expect(panel).not.toMatch(/\bdisplay:\s*'none'/);
    expect(panel).not.toMatch(/visibility:\s*'hidden'/);
  });

  it('C3 真修的落点在源码里（⛔ 只在台账里宣布已修）', () => {
    expect(panel).toMatch(/import \{ AI_PANEL_FULL_SCROLL_H, fitAiPanelCompactW, fitAiPanelVertical \} from '\.\/aiPanelFit';/);
    expect(fitSrc).toContain('export function fitAiPanelVertical');
    expect(fitSrc).toContain('export const AI_PANEL_COMPACT_H');
  });
});

describe('R619 W・fitAiDockWidth 横向三段钳（floor＝现场 min-content 读数）', () => {
  const HOST = 239;   // ＝EDITOR_HOST_MIN（正本在 sideColumnFit，这里按链取值写档）
  it('W1 宽窗零动作：budget 装得下 userW＝原样交回', () => {
    expect(fitAiDockWidth({ iw: 1440, abW: 48, sideW: 300, userW: 320, hostMin: HOST })).toEqual({ width: 320, clamped: false });
  });
  it('W2 钳制段：500 档侧栏收起后 budget 213＝坞让宽（真窗 480 溢出族的主修靶）', () => {
    expect(fitAiDockWidth({ iw: 500, abW: 48, sideW: 0, userW: 240, hostMin: HOST })).toEqual({ width: 213, clamped: true });
  });
  it('W3 极端段：440 档 budget 153＜floor 170＝坞守地板、宿主吃跌破 239（⛔ 坞越界⛔ 自动关坞）', () => {
    expect(fitAiDockWidth({ iw: 440, abW: 48, sideW: 0, userW: 240, hostMin: HOST })).toEqual({ width: AI_DOCK_FLOOR_W, clamped: true });
    expect(AI_DOCK_FLOOR_W).toBe(170);   // 地板字据＝r619-floor 探针 160 档 min-content 168 出红・180 档全净
  });
  it('W4 首帧量不到＝原样交回（R591 顺序家法：⛔ 拿没量到当已窄）', () => {
    expect(fitAiDockWidth({ iw: 0, abW: 48, sideW: 0, userW: 240, hostMin: HOST })).toEqual({ width: 240, clamped: false });
    expect(fitAiDockWidth({ iw: 500, abW: 48, sideW: 0, userW: 0, hostMin: HOST })).toEqual({ width: 0, clamped: false });
  });
  it('W5 让界恰形：budget==userW 那颗边界不钳（⛔ 抖一档）', () => {
    expect(fitAiDockWidth({ iw: 48 + 0 + HOST + 240, abW: 48, sideW: 0, userW: 240, hostMin: HOST })).toEqual({ width: 240, clamped: false });
  });
  it('W6 单调性：窗逐颗变窄 width 非增且恒 ≥ floor', () => {
    let prev = Number.POSITIVE_INFINITY;
    for (let iw = 700; iw >= 380; iw -= 20) {
      const r = fitAiDockWidth({ iw, abW: 48, sideW: 0, userW: 240, hostMin: HOST });
      expect(r.width).toBeLessThanOrEqual(prev);
      expect(r.width).toBeGreaterThanOrEqual(AI_DOCK_FLOOR_W);
      prev = r.width;
    }
  });
});

describe('R619 X・IdeShell 接线钉（现读供料・持久态不脏）', () => {
  const shell = readFileSync(resolve(ROOT, 'src/app/IdeShell.tsx'), 'utf8');
  it('X1 clamp 效果接 rowMeasure＋sideFit 现值（⛔ 拿常量猜）', () => {
    expect(shell).toContain("fitAiDockWidth({ iw: rowMeasure.iw, abW: rowMeasure.abW, sideW: sideFit.width, userW, hostMin: EDITOR_HOST_MIN })");
  });
  it('X2 普通宽窗只记用户宽度（R625 换代＝拖窗现读照记）；钳中先挡落盘，退钳才恢复（⛔ 240↔320 互相对拍——拉回腿窗外才发・值同源 userW）', () => {
    const start = shell.indexOf('const aiUserWRef = useRef(AI_PANEL_WIDTH);');
    const end = shell.indexOf('// 块⑤：工作台焦点台账', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const effect = shell.slice(start, end);
    expect(effect).toContain('if (aiW > 0) aiUserWRef.current = aiW;');
    expect(effect).not.toContain('if (!fit.clamped && aiW > 0) aiUserWRef.current = aiW;');
    // R625 注：钉吃全形（含 api 链）——⛔ 裸 `setSize(` 会被注释里提及的次数误爆（X2 换代实锤）。
    expect(effect.match(/panel\.api\.group\.api\.setSize\(/g)).toHaveLength(4);
    expect(effect.indexOf('aiClampGuardRef.current = true')).toBeLessThan(effect.indexOf('panel.api.group.api.setSize({ width: fit.width })'));
    expect(effect.indexOf('aiClampGuardRef.current = false')).toBeLessThan(effect.indexOf('panel.api.group.api.setSize({ width: userW })'));
    expect(effect).toContain('panel.api.group.api.setSize({ width: userW });');
  });
  it('X3 约束两态：咬中放 floor、退咬交回 240，并带侧栏留座的上限', () => {
    expect(shell).toContain('const minW = fit.clamped ? AI_DOCK_FLOOR_W : AI_PANEL_MIN_WIDTH;');
    expect(shell).toContain('setConstraints({ minimumWidth: minW, maximumWidth: maxConstraint })');
    expect(shell).toContain('const maxConstraint = maxW ?? Number.MAX_SAFE_INTEGER;');
    expect(shell).toContain("sideW: sideWidth,");
    expect(shell).toContain("minimum: AI_PANEL_MIN_WIDTH,");
  });
  it('X4 布局确有落盘腿（首发反钉抓正形）⇒ 咬中短路写・退咬补写（钳值⛔ 进分档键）', () => {
    expect(shell).toMatch(/localStorage\.setItem\(layoutKeyFor\(status\?\.projectRoot\), JSON\.stringify\(api\.toJSON\(\)\)\)/);
    expect(shell).toContain('if (aiClampGuardRef.current) return;');
    expect(shell).toContain('layoutWriteRef.current = write;');
    expect(shell).toContain('aiClampGuardRef.current = false;');
    expect(shell).toContain('layoutWriteRef.current?.();');
  });
  it('X5 R624 补拍腿（真窗判别字据 r624-disc・noop 档：⛔ 改规则只补一拍 resize 即收假稳态・双 rAF 单拍被 settle 重排盖回 r624-seq3）⇒ 三拍 setSize 后各补 nudge()・单发闸・帧拍+500/1500/3000ms', () => {
    const start = shell.indexOf('const aiUserWRef = useRef(AI_PANEL_WIDTH);');
    const end = shell.indexOf('// 块⑤：工作台焦点台账', start);
    const effect = shell.slice(start, end);
    expect(effect.match(/panel\.api\.group\.api\.setSize\(/g)).toHaveLength(4);
    expect(effect.match(/nudge\(\);/g)).toHaveLength(3);
    expect(effect).toContain('const aiNudgeRef = useRef(false);');
    expect(effect).toContain('if (aiNudgeRef.current) return;');
    expect(effect).toContain("const beat = () => window.dispatchEvent(new Event('resize'));");
    expect(effect).toContain('setTimeout(beat, 500);');
    expect(effect).toContain('setTimeout(beat, 1500);');
    expect(effect).toContain('setTimeout(beat, 3000);');
    expect(effect).toContain("setTimeout(() => { aiNudgeRef.current = false; }, 3100);");
  });
  it('X6 R625 绝对锁（真窗字据 r625-inflate2＝比例锁漂移 320→396→1113→513→1411 单调放大・r625-sash＝拖窗可辨）⇒ 拖窗内照记・窗外偏差 setSize(userW) 拉回・键盘连按延时窗', () => {
    const start = shell.indexOf('const aiUserWRef = useRef(AI_PANEL_WIDTH);');
    const end = shell.indexOf('// 块⑤：工作台焦点台账', start);
    const effect = shell.slice(start, end);
    expect(effect).toContain('const aiDragWindowRef = useRef(false);');
    expect(effect).toContain("closest?.('.dv-sash')");
    expect(effect).toContain('if (aiDragWindowRef.current) { if (aiW > 0) aiUserWRef.current = aiW; return; }');
    expect(effect).toContain('if (aiW > 0 && Math.abs(aiW - userW) > 1) {');
    expect(effect, '键盘 arrow 连按＝延时窗（⛔ keyup 即放＝掐断下一发）').not.toContain("window.addEventListener('keyup', up);");
    expect(effect).toContain('keyTimer = setTimeout(() => { aiDragWindowRef.current = false; }, 400);');
  });
});

describe('R620/#57 扫幕死路字据钉：thread-select 的 minWidth 地板案被真窗否掉', () => {
  it('S1 死路字据（真窗 r620-sweep4＝64 案上屏那发）：非但没救回挤瘪档，还把 header 尾部两颗钮顶出坞 ⇒ 源回滚留 minWidth: 0 现形', () => {
    expect(panel).toContain("style={{ flex: '1 1 90px', minWidth: 0, maxWidth: 118, height: 24,");
  });
  it('S2 挤瘪红仍开着（r620-sweep2 字据＝坞窄档 select 不可用形）⇒ 修向归 header 固有链让位（#57 立案），⛔ 拿 minWidth 硬顶', () => {
    expect(panel).toContain("'1 1 90px'");
    expect(panel).toContain('maxWidth: 118');
  });
});

describe('R626 Y・坞内横向 compact（fitAiPanelCompactW＝220 阈值・composer/消息 chip 让位）', () => {
  const root = resolve(__dirname, '../..');
  const composer = readFileSync(resolve(root, 'src/app/AgentComposerControls.tsx'), 'utf8');
  const css = readFileSync(resolve(root, 'src/app/ide.css'), 'utf8');
  it('Y1 表（阈值字据＝真窗 r626-squash：坞 193 挤瘪必触发・240 正常⛔ 触发・量不到⛔ 闪一帧窄态）', () => {
    expect(AI_PANEL_COMPACT_W).toBe(220);
    expect(fitAiPanelCompactW(193)).toBe(true);
    expect(fitAiPanelCompactW(219)).toBe(true);
    expect(fitAiPanelCompactW(220)).toBe(false);
    expect(fitAiPanelCompactW(240)).toBe(false);
    expect(fitAiPanelCompactW(0)).toBe(false);
    expect(fitAiPanelCompactW(-1)).toBe(false);
  });
  it('Y2 接线：同一根 RO 顺带量宽（⛔ 第二观察器）＋data 属性下发（⛔ prop 散进子组件＝竖向账同族家法）', () => {
    expect(panel).toContain('const [dockW, setDockW] = useState(0);');
    expect(panel).toContain('setDockW((v) => (Math.abs(v - w) > 1 ? w : v));');
    expect(panel).toContain('data-workbench-ai-compact-w={wcompact ? \'1\' : \'0\'}');
  });
  it('Y3 让位形＝CSS 收文字（icon+chevron 独活・title 全义）・两 trigger 有锚', () => {
    expect(css).toContain('[data-workbench-ai-compact-w="1"] [data-vv-trigger-label] { display: none; }');
    expect((composer.match(/data-vv-trigger-label=""/g) ?? []).length).toBe(2);
  });
  it('Y4 消息路径 chip＝ellipsis 截尾形（正本＝composer 未发送 chip 同款・⛔ 留 anywhere 竖排残形）', () => {
    const seg = panel.slice(panel.indexOf('data-workbench-ai-message-attachment'));
    expect(seg.slice(0, 900)).toContain("textOverflow: 'ellipsis'");
    expect(seg.slice(0, 900)).toContain("whiteSpace: 'nowrap'");
    expect(seg.slice(0, 900)).not.toContain("overflowWrap: 'anywhere'");
  });
});

