import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R687：API 配置钮忙碌期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('busy 或无 agent 时用 aria-disabled，不挂原生 disabled', () => {
    expect(source).toContain('aria-disabled={busy || !agent || undefined}');
    expect(source).not.toContain('disabled={busy}');
  });

  it('忙碌/无目标时点击短路，灰态与手型同步', () => {
    expect(source).toContain('if (!busy && agent) onConfigOpenChange(!configOpen);');
    expect(source).toContain("cursor: busy || !agent ? 'default' : 'pointer'");
    expect(source).toContain('opacity: busy || !agent ? 0.55 : 1');
  });
});
