import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8');

describe('R667kh：底部面板 tab 环序与 Home/End', () => {
  it('活动 tab 才在 Tab 序里', () => {
    const s = src();
    expect(s).toContain("tabIndex={tab === 'problems' ? 0 : -1}");
    expect(s).toContain("tabIndex={tab === 'output' ? 0 : -1}");
    expect(s).toContain("tabIndex={tab === 'terminal' ? 0 : -1}");
  });
  it('Home/End 直达首末 tab', () => {
    expect(src()).toContain("const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];");
  });
});
