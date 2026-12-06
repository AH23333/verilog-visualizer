/**
 * R592／#30 窄窗下一行里各列的落位（外层资源管理器侧栏按「宿主保底」封顶）。
 *
 * A＝纯函数表（`src/app/sideColumnFit.ts`）——每案都对着真窗读数（`.tmpbuild/r592-diag2.log`：侧栏 300
 *   在 1920／1000／820／640／560／480／400 七档纹丝不让，宿主随之 1252／652／472／292／212／132／100）。
 * B＝接线源码钉（`src/app/IdeShell.tsx`）——⛔ DOM（jsdom 量不出 dockview 的真实分账，那归台架）。
 *
 * ⛔ 写成 `.tsx`：`vitest.config.ts:20` 的 include 只列 `*.test.ts` / `*.test.mjs`，`.tsx` 测试静默不跑（R590 踩过）。
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  EDITOR_HOST_MIN,
  SIDE_ACTIVITYBAR_W,
  fitSideColumn,
} from '../../src/app/sideColumnFit';
import {
  SANDBOX_CANVAS_MIN,
  SANDBOX_HANDLE_OVERHANG,
  SANDBOX_SIDEBAR_MIN,
  SANDBOX_SIDEBAR_RAIL,
  fitSandboxSidebar,
} from '../../src/components/sandboxSidebarFit';

const ROOT = resolve(__dirname, '../..');
const shell = readFileSync(resolve(ROOT, 'src/app/IdeShell.tsx'), 'utf8');

/** 取锚点所在行（可选多带 span 行）——⛔ 用 `indexOf(')')` 那种会在同行内截断的取法（本批自伤过一次）。 */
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

/** 用户拖出来的那颗档（默认 300＝VS Code layout.ts:2879，被 ideShell.test.ts:315 钉着）。 */
const U = 300;
/** 侧栏下界正本（VS Code sidebarPart.ts:48，被 ideShell.test.ts:313/316 钉着）。 */
const MIN = 170;
const wide = (iw: number, aiW = 0) => fitSideColumn({ iw, userSide: U, aiW, sideMin: MIN });

describe('R592 A) 外层侧栏落位表（纯函数逐颗复算，界都对着真窗读数）', () => {
  it('宿主那颗最小可用⛔ 是手抄的孤数＝由内层三常量推导（两算式接成一条链，单一主人）', () => {
    expect(EDITOR_HOST_MIN).toBe(SANDBOX_CANVAS_MIN + SANDBOX_SIDEBAR_RAIL + SANDBOX_HANDLE_OVERHANG);
    // 真窗定案读数：宿主 239 ⇒ 内层必然还能给画布 200（`SANDBOX_CANVAS_MIN`）。
    expect(EDITOR_HOST_MIN).toBe(239);
    expect(SIDE_ACTIVITYBAR_W).toBe(48);   // ide.css `.ide-activitybar{width:48px}`；真窗 ab=[0,48,48]
  });

  it('iw≤0＝还没量到 ⇒ 原样交回用户的档（⛔ 首帧闪一下窄态——R591 表测真咬出来的顺序教训同款）', () => {
    for (const iw of [0, -1, NaN]) {
      const r = fitSideColumn({ iw, userSide: U, aiW: 320, sideMin: MIN });
      expect(r.width, `iw=${iw} 该原样`).toBe(U);
      expect(r.capped).toBe(false);
      expect(r.starved).toBe(false);
    }
  });

  it('1920 真窗那一发（AI 坞 320 在场）＝装得下 ⇒ ⛔ 碰用户的 300', () => {
    const r = wide(1920, 320);
    expect(r.width).toBe(U);
    expect(r.capped).toBe(false);
    // 宿主此刻＝1920−48−300−320＝1252＝真窗读数，远大于 239。
    expect(1920 - SIDE_ACTIVITYBAR_W - r.width - 320).toBe(1252);
  });

  it('1000／820／640 三档（AI 坞被 R392 沿判定收掉＝0）＝都还装得下 ⇒ 封顶⛔ 出手', () => {
    for (const iw of [1000, 820, 640]) {
      const r = wide(iw);
      expect(r.width, `iw=${iw}`).toBe(U);
      expect(r.capped, `iw=${iw}`).toBe(false);
    }
    // 640 的宿主＝292（真窗同值）＝这颗界恰好⛔ 咬的最小一档。
    expect(640 - SIDE_ACTIVITYBAR_W - U).toBe(292);
  });

  it('560 真窗现场＝宿主只剩 212（画布 176）⇒ 封到 273，宿主恰好回到 239', () => {
    const r = wide(560);
    expect(r.width).toBe(273);
    expect(r.capped).toBe(true);
    expect(r.starved).toBe(false);
    expect(560 - SIDE_ACTIVITYBAR_W - r.width).toBe(EDITOR_HOST_MIN);
    // 旧形（⛔ 封顶）那档的宿主读数留档：212 ⇒ 画布 176（R591 那颗内层算式能救到的极限）。
    expect(560 - SIDE_ACTIVITYBAR_W - U).toBe(212);
  });

  it('480 封到 193 仍保住宿主；400 连下界都不够 ⇒ 整条收起（R615 拍板）并**如实报 starved**', () => {
    const a = wide(480);
    expect(a.width).toBe(193);
    expect(a.capped).toBe(true);
    expect(a.starved).toBe(false);
    const b = wide(400);
    expect(b.ceiling).toBe(400 - SIDE_ACTIVITYBAR_W - EDITOR_HOST_MIN);   // 113 < 170
    expect(b.width, 'starved 段＝渲染层收起（与用户自己按关钮同形・用户的档一字不动）').toBe(0);
    expect(b.capped).toBe(true);
    expect(b.starved, '收起后仍报实：有坞那段的真余归 #33 二段浮层案，⛔ 在本算式里假装消掉').toBe(true);
    // 旧形 400 那档：宿主 100、右缘 448＝越界视口 48px（真窗读数）；只封顶形给 182；收起形＝352 ⇒ 画布链达标。
    expect(400 - SIDE_ACTIVITYBAR_W - b.width).toBe(352);
    // R615 坞在场档（#33 一段）：480−48−240−239＝−47 ⇒ 收起＋报实；宿主 192＝真余登记（二段⛔ 本批）。
    const c = wide(480, 240);
    expect(c.ceiling).toBe(-47);
    expect(c.width).toBe(0);
    expect(c.starved).toBe(true);
    expect(480 - SIDE_ACTIVITYBAR_W - 240).toBe(192);
  });

  it('AI 坞在场要**扣它的实宽**（一颗常数罩不住 320／240／收拢三张脸）', () => {
    expect(wide(820).capped).toBe(false);                                             // 820 无 AI＝装得下
    const minAi = fitSideColumn({ iw: 820, userSide: U, aiW: 240, sideMin: MIN });
    const fullAi = fitSideColumn({ iw: 820, userSide: U, aiW: 320, sideMin: MIN });
    expect(minAi.width).toBe(293); expect(minAi.capped).toBe(true);                    // 820＋右坞 240
    expect(fullAi.width).toBe(213);                                                    // 820＋右坞 320 ⇒ 再让 80
    expect(minAi.width - fullAi.width).toBe(80);                                       // 差值恰＝两颗实宽之差（⛔ 写死比例）
  });

  it('单调性：窗越窄交回的侧栏⛔ 反弹（线性走 ceiling，触到下界后归零收起钉在 0，⛔ 越出用户的档）', () => {
    let prev = Number.POSITIVE_INFINITY;
    for (let iw = 1920; iw >= 320; iw -= 40) {
      const r = wide(iw);
      expect(r.width, `iw=${iw} 单调`).toBeLessThanOrEqual(prev);
      expect(r.width, `iw=${iw} 非收起档⛔ 跌破拖拽下界（170 那颗归 clampSide，收起是另一档）`).toSatisfy((w: number) => w === 0 || w >= MIN);
      expect(r.width, `iw=${iw} ⛔ 比用户的档还宽`).toBeLessThanOrEqual(U);
      prev = r.width;
    }
    expect(prev, '320 档早已进收起段').toBe(0);
  });

  it('capped 只在真咬到用户的档时才真（宽窗报封顶＝台账说谎的形状）', () => {
    expect(wide(1440).capped).toBe(false);
    expect(fitSideColumn({ iw: 560, userSide: 180, aiW: 0, sideMin: MIN }).capped).toBe(false);  // 用户本来就窄
    expect(fitSideColumn({ iw: 560, userSide: 480, aiW: 0, sideMin: MIN }).width).toBe(273);     // 拖到帽也照封
    expect(fitSideColumn({ iw: 560, userSide: 480, aiW: 0, sideMin: MIN }).capped).toBe(true);
  });

  it('abW 现读值真被吃掉（⛔ 拿 48 硬猜），而读到 0 回落常量⛔ 算出负 ceiling', () => {
    const guess = wide(560);
    const read = fitSideColumn({ iw: 560, userSide: U, aiW: 0, abW: 58, sideMin: MIN });
    expect(guess.width - read.width).toBe(10);
    expect(fitSideColumn({ iw: 560, userSide: U, aiW: 0, abW: 0, sideMin: MIN }).width).toBe(guess.width);
    expect(fitSideColumn({ iw: 560, userSide: U, aiW: 0, abW: -8, sideMin: MIN }).width).toBe(guess.width);
  });
});

describe('R592 B) 接线源码钉（⛔ DOM，只问落字）', () => {
  it('三量都现读：活动栏与 AI 坞各有元素锚，⛔ 只盯 innerWidth 猜分账', () => {
    const body = lineOf(shell, 'const measureRow', 9);
    expect(body).toContain("document.querySelector('[data-workbench-activitybar]')");
    expect(body, 'AI 坞实宽⛔ 现读＝320／240／收拢三张脸罩不住').toContain("document.querySelector('[data-workbench-ai-panel]')");
    expect(body).toContain('window.innerWidth');
    expect(body, '读到 0 要有兜底（⛔ 把 0 当实宽）').toContain('SIDE_ACTIVITYBAR_W');
  });

  it('落位只发生在下发 CSS var 那一拍（用户的档⛔ 动、⛔ 落盘）', () => {
    expect(lineOf(shell, "setProperty('--ide-side'"), 'CSS var 该吃落位值').toContain('sideFit.width');
    // 落盘那颗仍是用户的数：写 localStorage 那一行⛔ 引用 sideFit（引到＝把窄窗博弈固化进档）。
    expect(lineOf(shell, 'localStorage.setItem(SIDE_WIDTH_KEY'), '封顶值被写进档＝窄窗回来后用户的 300 悄悄变小').not.toContain('sideFit');
    expect(shell, '读档仍吃 clampSide（夹紧主人单一）').toContain('setSideWidth(clampSide(v));');
    expect(shell, '拖拽实时夹紧那颗主人⛔ 被换成两份数').toContain('clampSide(sideRight ? window.innerWidth - e.clientX : e.clientX - 48)');
  });

  it('量的拍子齐：挂载＋首帧一拍＋resize（带摘）＋坞增删／侧栏开合／视图换档', () => {
    expect(shell).toContain("window.addEventListener('resize', measureRow)");
    expect(shell, '侦听要摘（⛔ 卸载后还往已死的组件回写）').toContain("window.removeEventListener('resize', measureRow)");
    expect(shell, '首帧布局未落定＝再问一拍（⛔ 定时器轮询）').toContain('requestAnimationFrame(measureRow)');
    const beat = lineOf(shell, '[measureRow, auxTick, sideOpen, sideView]');
    for (const dep of ['auxTick', 'sideOpen', 'sideView']) {
      expect(beat, `重量拍少了 ${dep}`).toContain(dep);
    }
    // R619／560 幕字据：auxTick 同步量在 dockview 提交布局之前（重开坞 aiW 停 0＝钳拍漏触发）
    // ⇒ 该拍补了 rAF 第二问（挂载腿 :1743 同款口径）。单行旧形翻新＝多行两拍形。
    expect(shell, 'auxTick 拍⛔ 缺 rAF 补量（真窗重开坞实测漏钳）').toMatch(/return \(\) => \{ cancelAnimationFrame\(raf\); \};\s*\},\s*\[measureRow, auxTick, sideOpen, sideView\]/);
    expect(shell, '同值也回写＝每拍拖整壳重渲染').toContain('p.iw === next.iw');
  });

  it('下界交正本；R615 拍板的收起⛔ 走 state（算式旁 setSideOpen＝把窄窗博弈固化进用户的档），收起态必带 inert', () => {
    const call = lineOf(shell, 'fitSideColumn({');
    expect(call, '⛔ 把 170 抄成第二份').toContain('sideMin: SIDE_MIN');
    expect(call).toContain('userSide: sideWidth');
    expect(shell, '天花板给默认 320 留座，⛔ 连正常档一起压').toContain('const aiCap = Math.max(AI_PANEL_WIDTH, aiCeiling);');
    expect(call).toContain('aiW: Math.min(aiObserved, aiCap)');
    const region = lineOf(shell, 'const [rowMeasure, setRowMeasure]', 25);
    expect(region, '收起只发生在下发 var 那一拍＝用户的 sideOpen/sideWidth 照旧一字不动').not.toContain('setSideOpen');
    // R615／#33·R592：width=0 收起态的侧栏照旧挂载（sideOpen 还是真）——⛔ inert＝看不见钮树进 Tab 环＝隐形键盘陷阱。
    expect(shell, '收起态⛔ 补 inert（隐形可聚焦＝键盘陷阱那族）').toContain('inert={sideFit.width === 0}');
  });

  it('两算式接成一条链：外层给的宿主 239，内层必然还能还出一颗 ≥200 的画布', () => {
    const inner = fitSandboxSidebar(EDITOR_HOST_MIN, 240, false);
    expect(inner.autoCollapsed, '宿主恰好等于界＝内层该收起（拿 rail 换画布）').toBe(true);
    expect(inner.width).toBe(SANDBOX_SIDEBAR_RAIL);
    expect(EDITOR_HOST_MIN - SANDBOX_SIDEBAR_RAIL - SANDBOX_HANDLE_OVERHANG).toBe(SANDBOX_CANVAS_MIN);
    // 内层那颗的三道界（正本在 `sandboxSidebarFit.ts`，此处逐颗真算＝两算式的接缝⛔ 各说各话）：
    //   443 ⇒ 装得下（443−240−3＝200 恰好）；383 ⇒ 只缩不收起（383−200−3＝180 恰到下界）；382 ⇒ 收起。
    expect(fitSandboxSidebar(443, 240, false).collapsed).toBe(false);
    expect(fitSandboxSidebar(383, 240, false).collapsed).toBe(false);
    expect(fitSandboxSidebar(383, 240, false).width).toBe(SANDBOX_SIDEBAR_MIN);
    expect(fitSandboxSidebar(382, 240, false).autoCollapsed).toBe(true);
    // 外层出手的那一档由这条链定死：48＋300＋239＝587 ⇒ 587 装得下、586 起封顶（边界逐颗真算）。
    expect(wide(48 + U + EDITOR_HOST_MIN).capped).toBe(false);
    expect(wide(48 + U + EDITOR_HOST_MIN).width).toBe(U);
    expect(wide(48 + U + EDITOR_HOST_MIN - 1).capped).toBe(true);
    expect(wide(48 + U + EDITOR_HOST_MIN - 1).width).toBe(U - 1);
  });
});

describe('R592 C) 骨架列轨（真窗 400×700 实测的凭空可滚＝同 R591 那一族病根）', () => {
  const css = readFileSync(resolve(ROOT, 'src/app/ide.css'), 'utf8');

  it('.ide-shell 的列轨写 minmax(0, 1fr)：`auto` 轨下界＝内容 min-content ⇒ 轨宽 447.781px 而视口只有 400', () => {
    const at = css.indexOf('.ide-shell {');
    expect(at, '.ide-shell 不在册').toBeGreaterThan(-1);
    const block = css.slice(at, css.indexOf('}', at));
    expect(block, '列轨仍吃 auto＝窄窗被内容顶宽').toContain('grid-template-columns: minmax(0, 1fr);');
    expect(block, '行轨那颗是本颗的先例（35px｜minmax(0,1fr)｜24px）').toContain('grid-template-rows: 35px minmax(0, 1fr) 24px;');
    expect(block).toContain('overflow: hidden;');
    // 真余诚实：注释必念「R615 收起一段已拍板＋坞在场所余 192 归 #33 二段浮层案」——⛔ 写成一片已修。
    const note = css.slice(at, at + 1600);
    expect(note, '残余⛔ 写进注释＝台账无从判断还剩多少').toContain('SANDBOX_CANVAS_MIN');
    expect(note, '越界那颗已实测消掉（宿主 182／右缘 400）＝注释⛔ 还留着旧读数').toContain('182');
    expect(note, 'R615 裁决与 #33 二段案⛔ 进注释＝形状账断了线').toContain('R615');
  });
});
