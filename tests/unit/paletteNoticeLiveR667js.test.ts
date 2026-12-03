import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/CommandPalette.tsx'), 'utf8');

describe('R667js：命令面板脚注播报', () => {
  it('截断注与索引状态行均 status', () => {
    const s = src();
    expect(s).toContain('data-workbench-palette-truncated role="status" aria-live="polite"');
    expect(s).toContain('data-workbench-quickopen-notice role="status" aria-live="polite"');
  });
});
