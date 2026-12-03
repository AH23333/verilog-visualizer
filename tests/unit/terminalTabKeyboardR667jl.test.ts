import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8');

describe('R667jl：终端会话 tab 键盘走位', () => {
  it('活动 tab 可聚焦、aria-controls 指向面板，左右/Home/End 可达', () => {
    const s = src();
    expect(s).toContain("tabIndex={m.id === activeId ? 0 : -1}");
    expect(s).toContain('aria-controls="vv-term-host"');
    expect(s).toContain("e.key === 'ArrowRight'");
    expect(s).toContain("e.key === 'ArrowLeft'");
    expect(s).toContain("e.key === 'Home'");
    expect(s).toContain("e.key === 'End'");
    expect(s).toContain('id="vv-term-host" role="tabpanel"');
  });
});
