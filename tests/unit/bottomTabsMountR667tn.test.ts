import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8');

describe('R667tn：底面板三个 tabpanel 常驻（aria-controls 有落点）', () => {
  it('问题/输出两体不再条件渲染，改 hidden 切隐', () => {
    const s = src();
    expect(s).toContain('id="vv-bp-problems-body"');
    expect(s).toContain("aria-labelledby=\"vv-bp-tab-problems\" hidden={tab !== 'problems'}");
    expect(s).toContain('id="vv-bp-output-body"');
    expect(s).toContain("hidden={tab !== 'output'}");
    expect(s).toContain("hidden={tab !== 'terminal'}");
  });

  it('三颗 tab 的 aria-controls 目标 id 各恰有一颗', () => {
    const s = src();
    for (const id of ['vv-bp-problems-body', 'vv-bp-output-body', 'vv-bp-terminal-body']) {
      expect(s.split(`id="${id}"`).length - 1).toBe(1);
    }
  });

  it('⛔ 旧三目把 problems 体包成条件分支', () => {
    const s = src();
    expect(s).not.toContain("{tab === 'problems' ? (");
  });
});
