import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { claimEsc, releaseEsc, escBelongsTo } from '../../src/app/keyboardGuards';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/lib/useEscapeClose.ts'), 'utf8');

describe('R667uu：旧模态 Esc 也进全场台账', () => {
  it('钩子报到、只在最顶时动手、卸载销账', () => {
    const s = src();
    expect(s).toContain('const escId = useId();');
    expect(s).toContain('claimEsc(escId);');
    expect(s).toContain('if (!escBelongsTo(escId)) return;');
    expect(s).toContain('releaseEsc(escId);');
    expect(s).toContain('}, [prevFocus, escId]);');
  });

  it('后开者压住先开者；后开退场后先开重新最顶', () => {
    const base = 'r667uu-base';
    const top = 'r667uu-top';
    claimEsc(base);
    claimEsc(top);
    expect(escBelongsTo(top)).toBe(true);
    expect(escBelongsTo(base)).toBe(false);
    releaseEsc(top);
    expect(escBelongsTo(base)).toBe(true);
    releaseEsc(base);
  });
});
