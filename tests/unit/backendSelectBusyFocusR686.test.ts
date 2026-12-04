import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R686：AI 服务切换忙碌期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('后端下拉用 aria-disabled，不挂原生 disabled', () => {
    expect(source).toContain('aria-disabled={!agent || busy || undefined}');
    expect(source).not.toContain('disabled={!agent || busy}');
  });

  it('忙碌/无后端时 onChange 短路，焦点留在下拉', () => {
    expect(source).toContain('if (agent && !busy) void switchBackend(e.target.value);');
    expect(source).toContain('opacity: !agent || busy ? 0.55 : 1');
  });
});
