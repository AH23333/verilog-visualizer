import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/ErrorBoundary.tsx'), 'utf8');

describe('R667hy：崩窗后焦点落到重试', () => {
  it('重试钮 autoFocus', () => {
    const s = src();
    expect(s).toContain('autoFocus\n            onClick={this.handleReset}');
  });
});
