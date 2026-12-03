import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/ContextMenu.tsx'), 'utf8');

describe('R667hw：菜单内联输入框具名', () => {
  it('两处输入框都以所在项标签为名', () => {
    const s = src();
    expect(s).toContain('aria-label={item.label}');
    expect(s).toContain('aria-label={label}');
  });
});
