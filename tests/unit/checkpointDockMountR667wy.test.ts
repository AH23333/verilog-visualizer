import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667wy（c644）检查点坞⛔ 住在自动滚底的对话日志里', () => {
  const ai = read('src/app/AIPanel.tsx');

  it('坞挂在 AiThreadViewport 之外、ComposerRow 之前', () => {
    const logOpen = ai.indexOf('<AiThreadViewport>');
    const logClose = ai.indexOf('</AiThreadViewport>');
    const dock = ai.indexOf('<CheckpointDock runtime={runtime} onBusyChange={setCheckpointBusy} blocked={branchBusy} />');
    const composer = ai.indexOf('<ComposerRow', logClose);
    expect(logOpen).toBeGreaterThan(-1);
    expect(logClose).toBeGreaterThan(logOpen);
    expect(dock).toBeGreaterThan(logClose);
    expect(composer).toBeGreaterThan(dock);
  });

  it('滚动体里不再留第二份坞（⛔ 两处挂载）', () => {
    const log = ai.slice(ai.indexOf('<AiThreadViewport>'), ai.indexOf('</AiThreadViewport>'));
    expect(log).not.toContain('data-workbench-ai-checkpoints-host');
    expect(log).not.toContain('<CheckpointDock');
    expect(ai.match(/<CheckpointDock /g)?.length).toBe(1);
  });

  it('对话视口保 64px 地板（⛔ 被固定链压成 4px）', () => {
    const view = ai.slice(ai.indexOf('function AiThreadViewport'), ai.indexOf('type BranchBinding'));
    expect(view).toContain("minHeight: 64");
    expect(view).toContain('overflowY: \'auto\'');
  });

  it('矮坞隐藏与第二行重复的演示警示卡（⛔ 删警告本身）', () => {
    expect(ai).toContain('short={dockH > 0 && dockH < AI_PANEL_FULL_SCROLL_H}');
    expect(ai).toContain("{agent?.backend === 'mock' && !short && (");
    expect(ai).toContain("当前只是演示，不会连接真实 AI。");
  });

  it('固定条不吃 flex 余量，横向与日志内边对齐', () => {
    const host = ai.slice(ai.indexOf('data-workbench-ai-checkpoints-host'), ai.indexOf('</div>', ai.indexOf('data-workbench-ai-checkpoints-host')));
    expect(host).toContain("flex: 'none'");
    expect(host).toContain("margin: '4px 12px 0'");
  });
});
