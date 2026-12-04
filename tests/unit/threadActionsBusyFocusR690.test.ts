import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R690：会话操作/新会话忙碌期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('两颗都用 aria-disabled，不挂原生 disabled', () => {
    const more = source.indexOf('data-workbench-ai-thread-more=');
    const newBtn = source.indexOf('data-workbench-ai-thread-new');
    for (const [at, len] of [[more, 420], [newBtn, 320]] as const) {
      const block = source.slice(at, at + len);
      expect(block).toContain('aria-disabled={blocked || undefined}');
      expect(block).not.toContain('disabled={blocked}');
    }
  });

  it('blocked 时点击短路，灰态/手型同步', () => {
    expect(source).toContain("if (!blocked) (panel === 'menu' ? closePanel() : openPanel('menu', event.currentTarget));");
    expect(source).toContain('if (!blocked) onNew();');
    expect((source.match(/opacity: blocked \? 0\.55 : 1, cursor: blocked \? 'default' : 'pointer'/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});
