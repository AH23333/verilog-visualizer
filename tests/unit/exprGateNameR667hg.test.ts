import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/ExprGenDialog.tsx'), 'utf8');

describe('R667hg：存部件名输入框具名', () => {
  it('勾选存为部件后出现的名字框有 aria-label', () => {
    expect(src()).toContain('aria-label={t(\'部件名\')}');
  });
});
