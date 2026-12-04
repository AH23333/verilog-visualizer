import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/app/closeGuard.ts'), 'utf8');

describe('R667va：脏格关闭守卫的 Esc 进全场台账', () => {
  it('弹框报到、任一路径收单都销账', () => {
    const s = src();
    expect(s).toContain("const CLOSE_GUARD_ESC_ID = 'ide-close-guard';");
    expect(s).toContain('claimEsc(CLOSE_GUARD_ESC_ID);');
    expect(s).toContain('releaseEsc(CLOSE_GUARD_ESC_ID);');
  });

  it('只有自己最顶时才吞 Esc', () => {
    const s = src();
    const guard = s.indexOf('if (!escBelongsTo(CLOSE_GUARD_ESC_ID)) return;');
    const prevent = s.indexOf('e.preventDefault();', s.indexOf('const onEsc'));
    expect(guard).toBeGreaterThan(0);
    expect(prevent).toBeGreaterThan(guard);
  });
});
