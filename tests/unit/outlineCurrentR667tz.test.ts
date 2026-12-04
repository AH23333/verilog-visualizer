import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/OutlineView.tsx'), 'utf8');

describe('R667tz：大纲当前符号的 aria-current', () => {
  it('跟着光标的那一行在 class 之外同时报 aria-current=true', () => {
    const s = src();
    expect(s).toContain('aria-current={r === activeRow ? \'true\' : undefined}');
    expect(s).toContain("className={'ide-outline-row' + (r === activeRow ? ' ide-outline-row-active' : '')}");
  });
});
