import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/app/PeekOverlay.tsx'), 'utf8');

describe('R667vc：Peek 浮层的全局键盘进 Esc 台账', () => {
  it('开层报到、关层销账', () => {
    const s = src();
    expect(s).toContain('const escId = useId();');
    expect(s).toContain('claimEsc(escId);');
    expect(s).toContain('releaseEsc(escId);');
    expect(s).toContain('}, [open, escId]);');
  });

  it('不在最顶时一颗键都不抢', () => {
    const s = src();
    const guard = s.indexOf('if (!escBelongsTo(escId)) return;');
    const escape = s.indexOf("if (e.key === 'Escape')", s.indexOf('const onKey'));
    expect(guard).toBeGreaterThan(0);
    expect(escape).toBeGreaterThan(guard);
  });
});
