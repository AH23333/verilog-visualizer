import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/openWindowDecision.ts'), 'utf8');

describe('R667fk：开窗决策失败收口 errorText', () => {
  it('记住/新窗/换根三处都不再裸 String(message)', () => {
    const s = src();
    expect(s).toContain("import { errorText } from './errorText'");
    expect(s).toContain('return errorText(e, 120)');
    expect(s).toContain('out.openError = errorText(e, 200)');
    expect(s).toContain('const msg = errorText(e, 400)');
    expect(s).not.toContain('String((e as { message?: string })');
  });
});
