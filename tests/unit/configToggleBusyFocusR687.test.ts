import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R687：API 配置钮忙碌期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('busy 时用 aria-disabled，不挂原生 disabled', () => {
    expect(source).toContain('aria-disabled={busy || undefined}');
    expect(source).not.toContain('disabled={busy}');
  });

  it('忙碌时点击短路，灰态与手型同步', () => {
    expect(source).toContain('if (!busy) onConfigOpenChange(!configOpen);');
    expect(source).toContain("cursor: busy ? 'default' : 'pointer'");
    expect(source).toContain('opacity: busy ? 0.55 : 1');
  });
});
