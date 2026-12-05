/**
 * R610／#49：检查点名册格（CheckpointInbox `[data-vv-cp-rows]`）竖向帽并轨 `aiPanelFit`。
 *
 * 立案真窗（`.tmpbuild/r610-diag.out.log`・1440×300・坞 207・名册 37 颗）：
 *  改前＝固定 440 在矮坞让格子上半常驻 `.ide-ai-dock{overflow:hidden}` 裁区；
 *  修后现场＝`rowsMaxH=90px`（var 生效字据）。高窗＝440 同值＝改前行为（`r610-post.out.log`
 *  reach-tall-last 与修前逐字段合）。本尺钉纯函数三段＋两颗字面，⛔ 拿「没报错」当「量到了」。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  AI_PANEL_INBOX_ROWS_MAX,
  AI_PANEL_INBOX_ROWS_INSET,
  AI_PANEL_INBOX_ROWS_FLOOR,
  AI_PANEL_COMPACT_H,
  fitAiPanelVertical,
} from '../../src/app/aiPanelFit';

const ROOT = resolve(__dirname, '../..');

describe('R610 名册格竖向帽（fitAiPanelVertical.inboxRowsMaxHeight）', () => {
  it('常量真值：440 / 117 / 90（117＝207−90 实测直落）', () => {
    expect(AI_PANEL_INBOX_ROWS_MAX).toBe(440);
    expect(AI_PANEL_INBOX_ROWS_INSET).toBe(117);
    expect(AI_PANEL_INBOX_ROWS_FLOOR).toBe(90);
  });

  it('高窗（坞 1106）＝440 同值＝改前一字不动（零回归钉）', () => {
    expect(fitAiPanelVertical(1106).inboxRowsMaxHeight).toBe(440);
    // 触发线之上的每一档都⛔ 让位（只在有字据的 compact 段吃 inset）。
    expect(fitAiPanelVertical(AI_PANEL_COMPACT_H + 1).inboxRowsMaxHeight).toBe(440);
    expect(fitAiPanelVertical(807).inboxRowsMaxHeight).toBe(440);
  });

  it('compact 档吃坞现高：207→90・300→183（真窗 r610-diag 的 rowsMaxH 现场）', () => {
    expect(fitAiPanelVertical(207).inboxRowsMaxHeight).toBe(90);
    expect(fitAiPanelVertical(300).inboxRowsMaxHeight).toBe(183);
    expect(fitAiPanelVertical(250).inboxRowsMaxHeight).toBe(133);
  });

  it('地板 90：再矮的坞也保一整行钮族（配合 rootScroll 兜底缝可达）', () => {
    expect(fitAiPanelVertical(150).inboxRowsMaxHeight).toBe(90);
    expect(fitAiPanelVertical(90).inboxRowsMaxHeight).toBe(90);
  });

  it('量不到坞高＝null（调用处吃 440 字面兜底＝改前行为；⛔ 首帧 0 闪矮态）', () => {
    expect(fitAiPanelVertical(0).inboxRowsMaxHeight).toBe(null);
    expect(fitAiPanelVertical(-5).inboxRowsMaxHeight).toBe(null);
  });

  it('CheckpointInbox 帽字面：量到＝现高 px，量不到＝var(--ai-inbox-rows-max, 440px)（⛔ 裸 440 回退）', () => {
    const src = readFileSync(resolve(ROOT, 'src/app/CheckpointInbox.tsx'), 'utf8');
    // R667sn：帽后来升级为「量到坞高直接落 px（免二次解析），量不到才吃 var 兜底」；
    // 旧钉只认 var 一支，会把更精确的现高支判红。两支都钉。
    expect(src).toContain("rowsMax === null ? 'var(--ai-inbox-rows-max, 440px)' : `${rowsMax}px`");
    expect(src).not.toMatch(/maxHeight:\s*440\s*[,}]/);
  });

  it('AIPanel var map 下发 --ai-inbox-rows-max，兜底字面 440px', () => {
    const src = readFileSync(resolve(ROOT, 'src/app/AIPanel.tsx'), 'utf8');
    expect(src).toContain("'--ai-inbox-rows-max'");
    expect(src).toContain("vfit.inboxRowsMaxHeight ? `${vfit.inboxRowsMaxHeight}px` : '440px'");
  });
});
