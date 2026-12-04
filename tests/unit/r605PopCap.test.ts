/**
 * R605／#15① 尺：线程弹层族的竖向帽吃坞现高（`--ai-pop-max`）。
 *
 * 立案正本＝真窗 `.tmpbuild/r605-cap3.out.log`（bad=0，逐步 error 全空）：
 *   UI 造满十二颗会话 → `1920×300` 矮坞（dock `[1600,71,320,207]`）开搜索面板：
 *   `box=[1622,104,280,280]`、`pastBottom=106`——结果层 `resScroll` 滚到底
 *   `stAfter=106`、`lastBottom=378 > dockBottom=278`、**reach=false**。
 *   这颗与 R604「帽内滚可达＝非红」**不同形**：滚动容器本体下半截在
 *   `.ide-ai-dock{overflow:hidden}` 的裁区里，⛔ 靠内滚救回＝固定帽 280 是错尺。
 *   同幕一发（`.tmpbuild/r605-pop.out.log`）＝menu/mutation/rename 三颗固有高
 *   （66/95/101）在 207 档全 reach=true＝本刀⛔ 动它们的视觉，只把帽源并轨。
 *
 * 修法＝帽走 `var(--ai-pop-max, 280)`，值由 aiPanelFit 按坞现高算：
 *   `max(FLOOR, min(MAX, dockH − INSET))`；高窗算下来＝280 同值（⛔ 视觉变化），
 *   量不到坞高＝null（var map 吃 '280px' 兜底＝改前行为）。
 *
 * 本尺两层：
 *   A) 纯函数表——帽值逐颗复算（含高窗同值、地板、边界、量不到兜底）；
 *   B) 接线钉——四颗弹层切片各吃 var（⛔ 全文件判＝假绿）、var map 在册、
 *      `maxHeight: 280,` 行内字面⛔ 残留（反向）。
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  fitAiPanelVertical,
  AI_PANEL_POP_MAX,
  AI_PANEL_POP_INSET,
  AI_PANEL_POP_FLOOR,
} from '../../src/app/aiPanelFit';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const ai = read('src/app/AIPanel.tsx');

describe('R605 A) 弹层帽纯函数表', () => {
  it('三颗常量在册且各有主（MAX＝改前字面、INSET＝真窗 dock.y 到面板顶距 33＋取整余量）', () => {
    expect(AI_PANEL_POP_MAX).toBe(280);
    expect(AI_PANEL_POP_INSET).toBe(35);
    expect(AI_PANEL_POP_FLOOR).toBe(120);
  });

  it('真窗肇事档 dockH=207 → 帽=172（面板底＝104+172≤坞底 278）', () => {
    expect(fitAiPanelVertical(207).popMaxHeight).toBe(207 - AI_PANEL_POP_INSET);
  });

  it('高窗 dockH=1106（cap3 幕 base12 读数）→ 帽=280＝与改前字面同值＝零回归', () => {
    expect(fitAiPanelVertical(1106).popMaxHeight).toBe(AI_PANEL_POP_MAX);
  });

  it('量不到（0/负）＝null（var map 吃 280px 兜底＝改前行为；⛔ 首帧闪矮帽）', () => {
    expect(fitAiPanelVertical(0).popMaxHeight).toBeNull();
    expect(fitAiPanelVertical(-40).popMaxHeight).toBeNull();
  });

  it('地板封底：dockH=150（算下来 115）→ 帽=FLOOR（搜索输入行＋两颗钮的最小形）', () => {
    expect(fitAiPanelVertical(150).popMaxHeight).toBe(AI_PANEL_POP_FLOOR);
  });

  it('compact 触发线两旁的帽值都按同式（300→265・301→266 封顶 280 前连续）', () => {
    expect(fitAiPanelVertical(300).popMaxHeight).toBe(265);
    expect(fitAiPanelVertical(315).popMaxHeight).toBe(280);
    expect(fitAiPanelVertical(316).popMaxHeight).toBe(280);
  });
});

describe('R605 B) 接线钉（node⛔ DOM・切片防串脸）', () => {
  const popStyle = (anchor: string, label: string): string => {
    const at = ai.indexOf(anchor);
    expect(at, `${label} 锚点在册`).toBeGreaterThan(0);
    const sAt = ai.indexOf('style={{', at);
    expect(sAt, `${label} 找不到 style 行`).toBeGreaterThan(at);
    // R667sm：属性变多后「400 字符内」假红；改成结构判据——锚点到 style 之间⛔ 再出现 ai 锚。
    expect(ai.slice(at + 1, sAt), `${label}：锚点与 style 之间冒出别的 ai 锚＝抓错邻居`)
      .not.toContain('data-workbench-ai-');
    expect(sAt - at, `${label}：锚点到 style 跨了 ${sAt - at} 字符（上界防跑飞）`).toBeLessThan(1200);
    return ai.slice(sAt, ai.indexOf('\n', sAt));
  };

  it('四颗弹层各吃 var(--ai-pop-max（menu/mutation/rename/search・⛔ 一颗漏网）', () => {
    for (const [anchor, label] of [
      ['data-workbench-ai-thread-menu=""', '会话操作菜单'],
      ['data-workbench-ai-thread-mutation-panel=""', '分叉/删除面板'],
      ['data-workbench-ai-thread-rename-panel=""', '重命名面板'],
      ['data-workbench-ai-thread-search-panel=""', '搜索面板'],
    ] as const) {
      expect(popStyle(anchor, label), `${label} 帽未并轨`).toContain("maxHeight: 'var(--ai-pop-max, 280)'");
    }
  });

  it('var map 下发口在册（坞根 style・popMaxHeight→px・null 吃 280px 兜底）', () => {
    expect(ai).toContain("['--ai-pop-max' as string]: vfit.popMaxHeight ? `${vfit.popMaxHeight}px` : '280px'");
  });

  it('反向：行内 `maxHeight: 280,` 字面⛔ 残留（并轨后全族走 var・R591 注释改脸后同样⛔ 假绿）', () => {
    expect(ai).not.toMatch(/maxHeight:\s*280,/);
  });
});
