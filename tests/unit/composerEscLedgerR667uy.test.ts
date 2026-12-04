import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/app/AgentComposerControls.tsx'), 'utf8');

describe('R667uy：输入区下拉的 Esc 也进全场台账', () => {
  it('开菜单报到、关菜单销账', () => {
    const s = src();
    expect(s).toContain('const menuEscId = useId();');
    expect(s).toContain('claimEsc(menuEscId);');
    expect(s).toContain('releaseEsc(menuEscId);');
  });

  it('只在自己最顶时吞 Esc，后开的上层先拿走', () => {
    const s = src();
    const guard = s.indexOf('if (!escBelongsTo(menuEscId)) return;');
    const effectKey = s.indexOf('const onKeyDown = (e: KeyboardEvent): void => {');
    const prevent = s.indexOf('e.preventDefault();', effectKey);
    expect(guard).toBeGreaterThan(0);
    expect(effectKey).toBeGreaterThan(0);
    expect(prevent).toBeGreaterThan(guard);
  });
});
