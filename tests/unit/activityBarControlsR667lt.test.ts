import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lt：活动栏开合补管辖域', () => {
  const src = () => readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');

  it('五个侧栏视图钮只在自身为当前视图时指向侧栏；面板钮指向底面板', () => {
    const s = src();
    expect((s.match(/aria-controls=\{sideVisible && sideView === '[a-z]+' \? 'vv-sidebar' : undefined\}/g) ?? []).length).toBe(5);
    expect(s).toContain("aria-controls={panelOpen ? 'vv-bottom-panel' : undefined}");
    expect(s).toContain('id="vv-sidebar"');
    expect(s).toContain('id="vv-bottom-panel"');
  });
});
