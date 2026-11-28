/**
 * R587 闸：浮层落位算式（`src/components/floatPlacement.ts`）。
 *
 * 立案证据（真窗 1920×1152，`p101 gate solo` 读数，`.tmpbuild/r587-repro2.log`）：
 * 沙盒画布**右侧**右键（x=1510）→ 菜单 280×492 落在 `left:1510`，右缘 1790；
 * 而它的包含块 `.ide-panel-host`（`contain:layout`）在 `[348,71,1252×1059]`＝右缘 **1600**
 * ⇒ `menuRightVsCbRight=+190`，同时 `menuRightVsVp=-130`（视口里"装得下"，所以旧算式⛔ 翻转）。
 * 两条后果当场量到：
 *   ① `host.scrollWidth` 1252→**1442**（`canScroll:190`）⇒ 面板凭空可滚；一滚就复现用户报的那张脸
 *      （实测 `scrollLeft=190` 时 wrapper `588→398`＝整块画布左移 190，右缘露底色＝「黑布」）；
 *   ② 出界那截的命中者⛔ 是菜单自己：三点采样 `self:false`，压着它的是 `[1612,195,296,747]`
 *      那颗 AI 面板坞格（菜单 z=2300 也翻不过去＝它困在包含块自己的层叠上下文里）＝「遮菜单」。
 * ⇒ 边界必须是**包含块 ∩ 视口**。修好后越不出界＝既不会凭空可滚，也不会被隔壁盖住（一根因治两症状）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { placeFloating, containingBlockSizeOf, type FloatBox } from '../../src/components/floatPlacement';

const REPO = join(__dirname, '..', '..');
const menuSrc = (): string => readFileSync(join(REPO, 'src', 'components', 'ContextMenu.tsx'), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

/** 真窗那一场的面板盒（视口系）：origin=cbDx/cbDy（实测 348/71），尺寸＝clientWidth/Height。 */
const HOST: FloatBox = { left: 348, top: 71, right: 348 + 1252, bottom: 71 + 1059 };
const VP = { w: 1920, h: 1152 };

describe('R587 ①：真窗那一场的回归案——菜单永不越出包含块', () => {
  it('画布右侧右键（x=1510，宽 280）：旧形落在 1510（出界 190），新形必须整块进盒', () => {
    const p = placeFloating(1510, 581, 280, 492, HOST, VP);
    expect(p.left + 280 <= HOST.right, '菜单右缘越出面板盒＝凭空造出可滚范围：' + JSON.stringify(p)).toBe(true);
    expect(p.left >= HOST.left, '菜单左缘越出面板盒：' + JSON.stringify(p)).toBe(true);
    expect(p.top + 492 <= HOST.bottom, '菜单下缘越出面板盒：' + JSON.stringify(p)).toBe(true);
    expect(p.top >= HOST.top);
  });
  it('盒内宽松处（x=900）照旧贴着光标放（⛔ 顺手改成"永远翻转"）', () => {
    const p = placeFloating(900, 400, 280, 200, HOST, VP);
    expect(p.left).toBe(900);
    expect(p.top).toBe(400);
  });
  it('包含块＝视口（挂壳根的齿轮菜单／TabMenu）时与旧算式逐颗同形（⛔ 换壳顺带改语义）', () => {
    const old = (x: number, y: number, w: number, h: number) => ({
      vx: (x + w <= VP.w - 8) ? x : Math.max(8, Math.min(x, VP.w - w - 8)),
      vy: (y + h <= VP.h - 8) ? y : Math.max(8, Math.min(y, VP.h - h - 8)),
    });
    const box: FloatBox = { left: 0, top: 0, right: VP.w, bottom: VP.h };
    for (const [x, y, w, h] of [[10, 10, 280, 200], [1800, 300, 280, 200], [1700, 1100, 280, 400], [500, 500, 280, 100]] as const) {
      const o = old(x, y, w, h);
      const n = placeFloating(x, y, w, h, box, VP);
      expect([n.left, n.top], `视口径旧新不同形 @${x},${y}：旧 ${JSON.stringify(o)} 新 ${JSON.stringify(n)}`).toEqual([o.vx, o.vy]);
    }
  });
});

describe('R587 ②：边界情形——窄栏与矮盒⛔ 把浮层夹成负数或顶出可点区', () => {
  it('盒子比菜单还窄（窄侧栏里右键）：落回盒原点＋边距，⛔ 负 left', () => {
    const narrow: FloatBox = { left: 0, top: 0, right: 200, bottom: 800 };
    const p = placeFloating(150, 100, 280, 300, narrow, VP);
    expect(p.left).toBe(8);
    expect(p.left).toBeGreaterThanOrEqual(0);
    expect(p.maxHeight).toBeGreaterThanOrEqual(140);
  });
  it('盒子比菜单还矮（矮坞格）：上限照给到最小可视高，⛔ 报 0 高（菜单整块看不见）', () => {
    const flat: FloatBox = { left: 0, top: 0, right: 1200, bottom: 120 };
    const p = placeFloating(100, 60, 280, 492, flat, VP);
    expect(p.maxHeight).toBeGreaterThanOrEqual(140);
    expect(p.top).toBeGreaterThanOrEqual(0);
  });
  it('面板盒被拖出屏（原点为负）：与视口取交集后仍⛔ 落到屏外', () => {
    const off: FloatBox = { left: -300, top: -200, right: 900, bottom: 700 };
    const p = placeFloating(820, 640, 280, 200, off, VP);
    expect(p.left + 280 <= 900, '右缘⛔ 越过盒：' + JSON.stringify(p)).toBe(true);
    expect(p.left >= 0, '⛔ 落到屏外：' + JSON.stringify(p)).toBe(true);
    expect(p.top >= 0);
  });
  it('下缘贴盒底：翻到光标上方（VS Code 菜单同款），⛔ 只夹不翻（夹完菜单顶盖住光标那一行）', () => {
    const p = placeFloating(600, HOST.bottom - 60, 280, 400, HOST, VP);
    expect(p.top + 400 <= HOST.bottom);
    expect(p.top).toBeLessThan(HOST.bottom - 60);
  });
});

describe('R587 ③：接线与纪律（源钉）', () => {
  it('ContextMenu 吃这颗算式，⛔ 再自己拿视口夹（同一事实⛔ 两份账）', () => {
    const body = strip(menuSrc());
    expect(body, 'ContextMenu ⛔ 接 placeFloating').toContain('placeFloating(');
    expect(body, 'ContextMenu ⛔ 找包含块').toContain('containingBlockSizeOf(');
    expect(body.includes('W - w - 8'), '视口当边界的旧算式必须退役：' + body).toBe(false);
    expect(body.includes('H - h - 8'), '视口当边界的旧算式必须退役').toBe(false);
    expect(body, '原点仍走实测 cbDx/cbDy（⛔ 换成第二套坐标）').toContain('placed.left - cbDx');
  });
  it('三处聚焦⛔ 卷宿主，而 ↑↓ 走查那臂**必须不加** preventScroll（长菜单要能让菜单自己滚）', () => {
    const body = strip(menuSrc());
    const prevent = body.match(/focus\(\{ preventScroll: true \}\)/g) || [];
    expect(prevent.length, 'preventScroll 臂数＝实测 3 处（挂载／开菜单／还焦点）：' + prevent.length).toBeGreaterThanOrEqual(3);
    expect(body, '↑↓ 走查那颗⛔ 加 preventScroll＝长菜单里选不见下面的项').toContain('btns[next].focus()');
  });
  it('包含块认的是 contain 关键字与 transform 族，⛔ 只认 class 名（换壳／改样式即失效）', () => {
    const src = readFileSync(join(REPO, 'src', 'components', 'floatPlacement.ts'), 'utf8').replace(/\r\n/g, '\n');
    const fn = strip(src).match(/export function containingBlockSizeOf[\s\S]*?\n\}/);
    expect(fn, 'helper ⛔ 在册').toBeTruthy();
    const body = fn![0];
    expect(body).toContain('layout');
    expect(body, '⛔ 只认 paint/strict/content 之一').toContain('paint');
    expect(body).toContain("cs.transform !== 'none'");
    expect(body, '⛔ 按类名认（.ide-panel-host 是样式细节，⛔ 当判据）').not.toContain('ide-panel-host');
    expect(typeof containingBlockSizeOf).toBe('function');
  });
  it('浮层⛔ 只此一处算边界（同族另写一份＝同一事实两份账）', () => {
    const files = ['src/app/TabMenu.tsx', 'src/components/SandboxSidebar.tsx', 'src/app/UnifiedTree.tsx', 'src/components/SandboxFileTree.tsx'];
    for (const f of files) {
      const src = strip(readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n'));
      expect(src.includes('innerWidth - '), f + ' 里另写了一份「按视口夹浮层」的算式（应吃 placeFloating）').toBe(false);
    }
  });
});
