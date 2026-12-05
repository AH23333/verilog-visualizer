import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AI_PANEL_STATUS_NARROW_CAP, fitAiPanelVertical } from '../../src/app/aiPanelFit';

describe('R964：窄坞状态行帽只压窄坞，宽坞/矮坞不回归', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('170px 窄坞 627 高：状态行帽 300，给 composer 留出完整盒', () => {
    const fit = fitAiPanelVertical(627, 170);
    expect(fit.compact).toBe(false);
    expect(fit.statusMaxHeight).toBe(AI_PANEL_STATUS_NARROW_CAP);
    expect(fit.statusMaxHeight).toBe(300);
  });

  it('240px 宽坞 / 480 档 193px 自然 300：不额外收', () => {
    expect(fitAiPanelVertical(627, 240).statusMaxHeight).toBe(0);
    expect(fitAiPanelVertical(627, 193).statusMaxHeight).toBe(300);
  });

  it('矮坞 compact 仍走 44px 帽；首帧未量到不闪帽', () => {
    expect(fitAiPanelVertical(300, 170).statusMaxHeight).toBe(44);
    expect(fitAiPanelVertical(0, 170).statusMaxHeight).toBe(0);
  });

  it('AIPanel 把现读宽一起交给纯函数（⛔ 只算不用）', () => {
    expect(source).toContain('const vfit = fitAiPanelVertical(dockH, dockW);');
    expect(source).toContain("['--ai-status-cap' as string]: vfit.statusMaxHeight ? `${vfit.statusMaxHeight}px` : 'none'");
  });
});
