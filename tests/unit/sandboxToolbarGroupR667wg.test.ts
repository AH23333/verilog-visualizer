import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wg：沙盒工具栏根补组名', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxToolbar.tsx'), 'utf8');

  it('根是带 aria-label 的 group，调试条仍在其中', () => {
    expect(src).toContain('<div data-sandbox-topbar role="group" aria-label={t(\'画布\')} style={{');
    expect(src).toContain('<div data-sandbox-debug-bar style={{');
  });
});
