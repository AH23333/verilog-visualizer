import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxExpandModal.tsx'), 'utf8');

describe('R667hq：内部电路失败对屏读报警', () => {
  it('expand-fail 是 alert', () => {
    expect(src()).toContain('data-testid="expand-fail" role="alert"');
  });
});
