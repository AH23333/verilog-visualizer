import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mm：沙盒画布区域名', () => {
  it('沙盒面板根是具名 region', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');
    expect(s).toContain('data-sandbox-pane-root role="region" tabIndex={-1} aria-label={canvasRegionLabel()}');
  });
});
