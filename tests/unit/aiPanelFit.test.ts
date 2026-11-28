/**
 * R594／#15① 矮窗里 AI 坞的竖向账（`src/app/aiPanelFit.ts`・纯函数表 ＋ `AIPanel.tsx` 接线钉）。
 *
 * A＝表测：每档都对着真窗读数写（正本 `.tmpbuild/r594-probe5.log`＝逐块高、`.tmpbuild/r594-probe4.log`＝越界名册）：
 *   `1440×300` ⇒ 坞 207／头 45／状态行 86／thread root 被压到 31／composer（FORM）135・底 340
 *   ⇒ 固定链 300 ＞ 坞 207，四块全 `flex:'0 0 auto'`＝⛔ 一颗肯让 ⇒ 发送钮越出坞底 62px、越出视口 40px
 *     并被 `.ide-ai-dock{overflow:hidden}` 切掉（`docSH==innerHeight`＝连页面滚动都没有）。
 *   `1280×420`（坞 327）实测 out=[]＝不越界 ⇒ 触发线 300 落在两档实测之间。
 * B＝接线钉：⛔ DOM（jsdom 量不出 dockview 的真实分账，那归台架）。
 * C＝反向钉：⛔ 借「压高度」偷偷删入口、⛔ 用 !important 硬压 inline、⛔ 横向那颗（无解段＝待拍）在这里代拍。
 *
 * ⛔ 写成 `.tsx`：`vitest.config.ts:20` 的 include 只列 `*.test.ts` / `*.test.mjs`（R590 踩过）。
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  AI_PANEL_COMPACT_CHAIN,
  AI_PANEL_COMPACT_H,
  AI_PANEL_THREAD_MIN,
  fitAiPanelVertical,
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

  it('A6 thread 地板只有一颗主人（⛔ 抄成两个孤数）', () => {
    expect(AI_PANEL_THREAD_MIN).toBe(132);
    const hits = fitSrc.split('\n').filter((l) => /(^|[^\w])132([^\w]|$)/.test(l) && !l.trim().startsWith('*') && !l.trim().startsWith('/'));
    expect(hits.length, `132 的行数=${hits.length}：${hits.join(' | ')}`).toBe(1);
  });

  it('A7 竖向专用：⛔ 掺进横向判据（那颗无解段＝待拍，⛔ 本批代拍）', () => {
    expect(fitAiPanelVertical.length).toBe(1);
    expect(fitSrc).not.toMatch(/innerWidth|viewportW|\biw\b|sideWidth/);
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
    expect(panel).toContain('const vfit = fitAiPanelVertical(dockH);');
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
    expect(panel).toMatch(/import \{ fitAiPanelVertical \} from '\.\/aiPanelFit';/);
    expect(fitSrc).toContain('export function fitAiPanelVertical');
    expect(fitSrc).toContain('export const AI_PANEL_COMPACT_H');
  });
});
