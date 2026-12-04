import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R689：切换会话下拉忙碌期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('blocked 时用 aria-disabled，不挂原生 disabled', () => {
    expect(source).toContain('aria-disabled={blocked || undefined}');
    const at = source.indexOf('data-workbench-ai-thread-select');
    const block = source.slice(at, at + 420);
    expect(block).not.toContain('disabled={blocked}');
  });

  it('blocked 时 onChange 短路，灰态/手型同步', () => {
    expect(source).toContain('if (!blocked) onSelect(e.target.value);');
    expect(source).toContain('opacity: blocked ? 0.55 : 1');
  });
});
