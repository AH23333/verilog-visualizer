/**
 * R591／#26 尺（窄宿主落位＋线程弹层高度帽）
 *
 * 立案正本＝真窗读数（`.tmpbuild/r591-diag.log` 步 `why-overflow`，视口 560×700）：
 *   `.ide-panel-host` = `[348,71,212,607]`、`scrollWidth 242` ⇒ **`canScroll:30`**，
 *   肇事＝`[data-sandbox-sidebar]`（`width:240px` ＋ `flexShrink:0`）越界 28px
 *   ＋右缘拖拽手柄 `right:-3` 越界 3px；同发量到 640×700 ⇒ `canScroll:0`（宿主 292）。
 *   ⇒ 侧栏把画布那格挤到 0（＝R589 像素那句「画布那格整格不见」的成因），
 *     且留下凭空可滚范围（＝R587 那一族病根：聚焦滚动会把画布往左卷）。
 *   `.tmpbuild/r591-menu.log` 步 `menu-facts`：`[data-workbench-ai-thread-menu]` =
 *   `[1728,109,180,66]`、`maxHeightStyle:"none"`、`overflowY:"visible"`、2 项 `clientH 64 == scrollH 64`
 *   ⇒ 今日不出界，但「无高度帽」＝R589 记在账上仍未改的那颗事实。
 *
 * 本尺两层：
 *   A) **纯函数表**（`sandboxSidebarFit`）——落位是真行为，数字逐颗复算；
 *   B) **接线源码钉**（node⛔ DOM）——三颗弹层各吃各的帽（切片钉，⛔ 全文件 toContain：
 *      同文件那颗搜索面板本来就有 `maxHeight: 280`，全文件判＝假绿）、侧栏内⛔ 第二套宽度探测、
 *      画布列 `minWidth: 0` 在场。
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  fitSandboxSidebar,
  SANDBOX_CANVAS_MIN,
  SANDBOX_CANVAS_MIN_FORCED,
  SANDBOX_HANDLE_OVERHANG,
  SANDBOX_SIDEBAR_MIN,
  SANDBOX_SIDEBAR_RAIL,
} from '../../src/components/sandboxSidebarFit';
import { fitSideColumn, EDITOR_HOST_MIN, SIDE_ACTIVITYBAR_W } from '../../src/app/sideColumnFit';
import { fitAiDockWidth } from '../../src/app/aiPanelFit';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

describe('R591 A) 窄宿主落位表（纯函数逐颗复算）', () => {
  it('常量与现场同尺（⛔ 漂成另一套数）', () => {
    expect(SANDBOX_HANDLE_OVERHANG).toBe(3);       // 手柄 right:-3
    expect(SANDBOX_SIDEBAR_RAIL).toBe(36);         // 收起态竖条
    expect(SANDBOX_SIDEBAR_MIN).toBe(180);         // 拖拽钳位下界
    expect(SANDBOX_CANVAS_MIN).toBe(200);
    expect(SANDBOX_CANVAS_MIN_FORCED).toBe(88);
  });

  it('用户已收起＝交回收起态（rail），⛔ 再拿宿主宽改判', () => {
    for (const hostW of [0, 120, 560, 1920]) {
      expect(fitSandboxSidebar(hostW, 240, true), `hostW=${hostW}`).toEqual({
        collapsed: true, width: SANDBOX_SIDEBAR_RAIL, autoCollapsed: false, capped: false,
      });
    }
  });

  it('hostW ≤ 0＝还没量到 ⇒ 原样交回（⛔ 拿 0 当证据让首帧闪一下收起）', () => {
    expect(fitSandboxSidebar(0, 240, false), '0').toEqual({ collapsed: false, width: 240, autoCollapsed: false, capped: false });
    expect(fitSandboxSidebar(-40, 240, false), '负数').toEqual({ collapsed: false, width: 240, autoCollapsed: false, capped: false });
    expect(fitSandboxSidebar(NaN, 240, false), 'NaN').toEqual({ collapsed: false, width: 240, autoCollapsed: false, capped: false });
  });

  it('装得下＝原样（room ≥ 画布最小），边界那颗正好成立', () => {
    expect(fitSandboxSidebar(1920, 240, false), '桌面常态').toEqual({ collapsed: false, width: 240, autoCollapsed: false, capped: false });
    const exact = 240 + SANDBOX_HANDLE_OVERHANG + SANDBOX_CANVAS_MIN;   // 443
    expect(fitSandboxSidebar(exact, 240, false), `恰好装得下 ${exact}`).toEqual({ collapsed: false, width: 240, autoCollapsed: false, capped: false });
    expect(fitSandboxSidebar(exact - 1, 240, false), '差 1px 就装不下').toMatchObject({ collapsed: false, capped: true });
  });

  it('真窗那颗 560 现场＝自动收起（侧栏 240＋手柄 3 塞不进 212 的宿主，画布保住整格）', () => {
    const fit = fitSandboxSidebar(212, 240, false);
    expect(fit).toEqual({ collapsed: true, width: SANDBOX_SIDEBAR_RAIL, autoCollapsed: true, capped: true });
    // 不变式：侧栏＋手柄 ⊂ 宿主（⇒ 宿主⛔ 再凭空可滚），画布拿到剩下的整格（212−36＝176＞修前那 0）
    expect(fit.width + SANDBOX_HANDLE_OVERHANG).toBeLessThan(212);
    expect(212 - fit.width - SANDBOX_HANDLE_OVERHANG, '画布那格拿到的宽').toBeGreaterThanOrEqual(SANDBOX_CANVAS_MIN_FORCED);
  });

  it('中段（宿主装得下画布最小但侧栏得缩）＝缩宽不收起，且缩到不低于拖拽下界', () => {
    const hostW = 420;                                  // 420−200−3 = 217 ≥ 180 ⇒ 缩
    const fit = fitSandboxSidebar(hostW, 240, false);
    expect(fit).toEqual({ collapsed: false, width: hostW - SANDBOX_CANVAS_MIN - SANDBOX_HANDLE_OVERHANG, autoCollapsed: false, capped: true });
    expect(fit.width).toBeGreaterThanOrEqual(SANDBOX_SIDEBAR_MIN);
    // 再窄一点（400−203＝197 仍 ≥180；395−203＝192…）直到跌破下界 ⇒ 翻成自动收起
    expect(fitSandboxSidebar(382, 240, false), '382−203＝179 < 180').toMatchObject({ collapsed: true, autoCollapsed: true });
    expect(fitSandboxSidebar(383, 240, false), '383−203＝180 ＝下界').toMatchObject({ collapsed: false, autoCollapsed: false, capped: true });
  });

  it('显式展开盖过自动收起（⛔ 假钮），但宽度仍封顶且给画布留 FORCED 最小', () => {
    const fit = fitSandboxSidebar(212, 240, false, true);
    expect(fit.collapsed, '用户点了展开就得真展开').toBe(false);
    expect(fit.autoCollapsed).toBe(false);
    expect(fit.capped).toBe(true);
    expect(fit.width + SANDBOX_HANDLE_OVERHANG).toBeLessThanOrEqual(212 - SANDBOX_CANVAS_MIN_FORCED);
    expect(fit.width).toBeGreaterThanOrEqual(SANDBOX_SIDEBAR_RAIL);
    // 宽宿主里显式展开＝不该被封顶（没有窄这回事）
    expect(fitSandboxSidebar(1920, 240, false, true), '宽格里显式展开＝原样').toMatchObject({ collapsed: false, width: 240, capped: true });
  });

  it('单调性：宿主越窄，交回的侧栏宽⛔ 反弹（rail → 缩 → 原样三段单调，⛔ 锯齿）', () => {
    let prev = 0;
    for (let hostW = 200; hostW <= 1200; hostW += 1) {
      const fit = fitSandboxSidebar(hostW, 240, false);
      const w = fit.collapsed ? fit.width : fit.width;
      expect(w, `hostW=${hostW} 处回退（${prev}→${w}）`).toBeGreaterThanOrEqual(prev);
      expect(fit.width + SANDBOX_HANDLE_OVERHANG, `hostW=${hostW} 处越界`).toBeLessThanOrEqual(hostW);
      prev = w;
    }
    expect(prev).toBe(240);   // 够宽后回到用户拖出来的那颗数
  });
});

describe('R591 B) 接线源码钉（⛔ DOM，只问落字）', () => {
  const canvas = stripComments(read('src/components/SandboxCanvas.tsx'));
  const sidebar = stripComments(read('src/components/SandboxSidebar.tsx'));
  const ai = stripComments(read('src/app/AIPanel.tsx'));

  it('画布侧只有一处宽度主人＝fit 交回值（侧栏吃 `sidebarFit.width`，⛔ 再把 sidebarW 原样递给盒子）', () => {
    expect(canvas).toContain('fitSandboxSidebar(hostW, sidebarW, sidebarCollapsed || sidebarCollapsedLocal, sidebarForcedOpen)');
    const at = canvas.indexOf('<SandboxSidebar');
    expect(at, 'SandboxSidebar 渲染点在册').toBeGreaterThan(0);
    const jsx = canvas.slice(at, at + 560);
    expect(jsx).toContain('sidebarCollapsed={sidebarFit.collapsed}');
    expect(jsx, '⛔ 把未封顶的用户宽直接递下去').not.toContain('sidebarW={sidebarW}');
    expect(jsx).toContain('sidebarW={sidebarFit.width}');
    expect(jsx, '自动收起态那颗钮必须真能展开（⛔ 假钮）').toContain('setSidebarForcedOpen(true)');
    expect(jsx, '栏头那颗收起钮要有主人（本批纠的既存假钮：prop 全仓无人传）').toContain('setSidebarCollapsedLocal((v) => !v)');
  });

  it('收起态的主人：prop 是权威（它翻脸本地态跟随），本地态⛔ 写进持久化', () => {
    const at = canvas.indexOf('const [sidebarCollapsedLocal, setSidebarCollapsedLocal]');
    expect(at, '本地收起态在册').toBeGreaterThan(0);
    const blk = canvas.slice(at, at + 700);
    expect(blk).toContain('setSidebarCollapsedLocal(sidebarCollapsed);');
    expect(blk).toContain('[sidebarCollapsed]');
    expect(canvas, '⛔ 把收起态塞进 localStorage（那是宽度那颗的键，语义不同）').not.toMatch(/localStorage\.setItem\([^)]*[Cc]ollapsed/);
  });

  it('宿主宽由 ResizeObserver 现读（⛔ 拿视口常量或 innerWidth 猜）', () => {
    const at = canvas.indexOf('const [hostW, setHostW]');
    expect(at, 'hostW 态在册').toBeGreaterThan(0);
    const blk = canvas.slice(at, at + 700);
    expect(blk).toContain('new ResizeObserver(read)');
    expect(blk, '量的是那颗 pane root（宿主内侧），⛔ 量 window').toContain('paneRootRef.current');
    expect(blk).toContain('ro.disconnect()');
    expect(canvas, '⛔ 用 innerWidth 当宿主宽').not.toMatch(/setHostW\(window\.innerWidth/);
  });

  it('画布那列 minWidth: 0（侧栏封顶后仍可能有别的内容，⛔ 再让宿主被撑出可滚范围）', () => {
    expect(canvas).toContain("flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden'");
  });

  it('侧栏内⛔ 第二套宽度探测（宿主宽只有调用方量得到；这里只吃 props）', () => {
    expect(sidebar, '侧栏⛔ 自量宿主').not.toContain('ResizeObserver');
    expect(sidebar, '侧栏⛔ 读 innerWidth').not.toContain('innerWidth');
    expect(sidebar).toContain('width: sidebarW, borderRight');
    expect(sidebar, 'gate 锚点⛔ 掉（`gateAnchors` 在册那颗）').toContain('data-testid="sidebar-resize"');
  });

  it('收起／展开两颗钮各有稳定锚＋aria-label（窄格里自动收起后全靠它们走回去）', () => {
    expect(sidebar, '展开那颗（竖条）缺锚').toContain('data-sandbox-sidebar-expand=""');
    expect(sidebar, '收起那颗（栏头）缺锚').toContain('data-sandbox-sidebar-collapse=""');
    expect(sidebar).toContain("aria-label={t('收起侧栏')}");
    expect(sidebar, '展开那颗的 aria 吃既有串（⛔ 为这颗新增 i18n 键）').toContain("aria-label={t('展开{what}'");
    // 出口那颗⛔ 住在「文件管理」那组里——真窗量到 palette／docMode 下整组不渲染＝`collapseBtn:null`
    const a = sidebar.indexOf('data-panel-title');
    const b = sidebar.indexOf('data-sandbox-sidebar-collapse');
    expect(a, '栏头标题锚在册').toBeGreaterThan(0);
    expect(b, '收起那颗在册').toBeGreaterThan(a);
    expect(sidebar.slice(a, b), '收起钮被关在 !docMode 那组里＝palette 下没出口').toContain('</>)}');
  });

  it('三颗线程弹层各吃各的高度帽（切片钉——⛔ 让搜索面板那颗现成的 maxHeight 顶缸）', () => {
    const capped = (anchor: string, label: string): void => {
      const at = ai.indexOf(anchor);
      expect(at, `${label} 锚点在册`).toBeGreaterThan(0);
      const sAt = ai.indexOf('style={{', at);
      expect(sAt, `${label} 找不到 style 行`).toBeGreaterThan(at);
      // R667sl：旧形拿「锚点到 style < 400 字符」防抓错邻居，但属性一多就假红。
      // 换成结构性判据：两者之间⛔ 再出现任何 data-workbench-ai- 锚＝style 属于下一颗弹层。
      expect(ai.slice(at + 1, sAt), `${label}：锚点与 style 之间又冒出一颗 ai 锚＝抓错邻居`)
        .not.toContain('data-workbench-ai-');
      expect(sAt - at, `${label}：锚点到 style 跨了 ${sAt - at} 字符（上界防跑飞）`).toBeLessThan(1200);
      const style = ai.slice(sAt, ai.indexOf('\n', sAt));       // 样式整行（同一颗元素的开标签内）
      expect(style.length, `${label}：style 抽出为空（⛔ 拿空气对账）`).toBeGreaterThan(20);
      expect(style, `${label} 缺高度帽（R605 起帽吃坞现高 var・兜底仍 280）`).toContain("maxHeight: 'var(--ai-pop-max, 280)'");
      expect(style, `${label} 缺内滚`).toContain("overflowY: 'auto'");
      expect(style).toContain("maxWidth: 'calc(100vw - 24px)'");
    };
    capped('data-workbench-ai-thread-menu=""', '会话操作菜单');
    capped('data-workbench-ai-thread-mutation-panel=""', '分叉/删除面板');
    capped('data-workbench-ai-thread-rename-panel=""', '重命名面板');
    // 同族第四颗（搜索面板）本就有帽——R605 起同吃 var（真窗 cap3 幕＝这顶固定帽越坞底裁死内滚）。
    // R667sl：旧形截 400 字符找 style；现开标签跨多行、属性多，必假红。同尺改走
    // 「锚点到 style 之间⛔ 再出现 ai 锚」的结构判据。
    const at = ai.indexOf('data-workbench-ai-thread-search-panel=""');
    const sAt = ai.indexOf('style={{', at);
    expect(sAt, '搜索面板找不到 style').toBeGreaterThan(at);
    expect(ai.slice(at + 1, sAt), '搜索面板锚点与 style 之间冒出别的 ai 锚').not.toContain('data-workbench-ai-');
    const styleLine = ai.slice(sAt, ai.indexOf('\n', sAt));
    expect(styleLine).toContain("maxHeight: 'var(--ai-pop-max, 280)'");
  });

  it('窄坞线程弹层 portal 到 body，四颗在固定包装内相对定位', () => {
    const at = ai.indexOf('function AiThreadSwitcher');
    const end = ai.indexOf('export default function AIPanel', at);
    expect(at, '线程切换器在册').toBeGreaterThan(-1);
    expect(end, 'AIPanel 边界在册').toBeGreaterThan(at);
    const switcher = ai.slice(at, end);
    expect(switcher, '弹层未出 Dockview 裁切宿主').toContain('createPortal(');
    expect(switcher, 'portal 容器不是 body').toContain('document.body,');
    expect(switcher, '固定定位包装缺锚').toContain('data-workbench-ai-thread-popover=""');
    expect(switcher, '坞高帽没有递进 portal').toContain("['--ai-pop-max' as string]: popoverPos.popMax");
    expect(switcher, 'portal 内点击被当成点外面').toContain('popoverRef.current?.contains(event.target as Node)');
    for (const [anchor, label] of [
      ['data-workbench-ai-thread-menu=""', '会话操作菜单'],
      ['data-workbench-ai-thread-mutation-panel=""', '分叉/删除面板'],
      ['data-workbench-ai-thread-rename-panel=""', '重命名面板'],
      ['data-workbench-ai-thread-search-panel=""', '搜索面板'],
    ] as const) {
      const anchorAt = switcher.indexOf(anchor);
      expect(anchorAt, `${label} 锚点在册`).toBeGreaterThan(-1);
      const styleAt = switcher.indexOf('style={{', anchorAt);
      expect(styleAt, `${label} 缺 style`).toBeGreaterThan(anchorAt);
      const style = switcher.slice(styleAt, switcher.indexOf('\n', styleAt));
      expect(style, `${label} 仍绝对定位回裁切宿主`).toContain("position: 'relative'");
      expect(style, `${label} 仍吃切换器内 top/right 锚`).not.toContain('top: 30');
    }
  });
});

describe('R623：侧栏预留用户坞宽，⛔ 钳值反推形成 205px 稳态', () => {
  it('527／480px 视口都先收侧栏，再落 240／193px 坞宽', () => {
    for (const [iw, expected] of [[527, 240], [480, 193]] as const) {
      const side = fitSideColumn({
        iw, abW: SIDE_ACTIVITYBAR_W, aiW: 320, userSide: 300, sideMin: 170, hostMin: EDITOR_HOST_MIN,
      });
      const dock = fitAiDockWidth({
        iw, abW: SIDE_ACTIVITYBAR_W, sideW: side.width, userW: 320, hostMin: EDITOR_HOST_MIN,
      });
      expect(side.width, `iw=${iw} 侧栏应整条让位`).toBe(0);
      expect(dock.width, `iw=${iw} 坞宽应一次落位`).toBe(expected);
    }
  });

  it('IdeShell 侧栏算式拿用户原宽与现宽的较大者，⛔ 把已钳现值当预留', () => {
    const shell = stripComments(read('src/app/IdeShell.tsx'));
    expect(shell).toContain('const aiObserved = editorEmpty ? 0 : rowMeasure.aiW > 0 ? Math.max(rowMeasure.aiW, aiUserWRef.current) : 0;');
    expect(shell).not.toContain('aiW: rowMeasure.aiW, userSide: sideWidth');
  });
});
