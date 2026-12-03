import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/doc/DocApp.tsx'), 'utf8');

describe('R667ig：绑定落点条可播报', () => {
  it('bindsaved 是 polite 状态区', () => {
    expect(src()).toContain('data-doc-bindsaved role="status" aria-live="polite"');
  });
});
