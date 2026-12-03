import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxToolbar.tsx'), 'utf8');

describe('R667hu：工具栏自定义门名输入具名', () => {
  it('placeholder 之外补 aria-label', () => {
    const s = src();
    expect(s).toContain('placeholder={t(\'自定义门名称\')}');
    expect(s).toContain('aria-label={t(\'自定义门名称\')}');
  });
});
