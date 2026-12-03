import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxExpandModal.tsx'), 'utf8');

describe('R667hs：内部电路缩放钮具名', () => {
  it('−/+/适应/1:1 四颗钮用动作名而非符号', () => {
    expect(src()).toContain('aria-label={tip}');
  });
});
