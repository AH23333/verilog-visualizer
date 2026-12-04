import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

describe('R667uz：会话切换浮层的 Esc 进全场台账', () => {
  it('开浮层报到、关浮层销账，且只随开关动', () => {
    const s = src();
    expect(s).toContain('const panelEscId = useId();');
    expect(s).toContain('claimEsc(panelEscId);');
    expect(s).toContain('return () => releaseEsc(panelEscId);');
    expect(s).toContain('}, [panel, panelEscId]);');
  });

  it('只有自己最顶时才吞 Esc 并关浮层', () => {
    const s = src();
    const guard = s.indexOf('if (!escBelongsTo(panelEscId)) return;');
    const effectKey = s.indexOf('const onKeyDown = (event: KeyboardEvent) => {');
    const prevent = s.indexOf('event.preventDefault();', effectKey);
    expect(guard).toBeGreaterThan(0);
    expect(prevent).toBeGreaterThan(guard);
  });
});
