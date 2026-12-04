import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mf：强制色模式焦点环', () => {
  it('高对比度模式下焦点可见性走系统 Highlight', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(s).toContain('@media (forced-colors: active)');
    expect(s).toContain('outline: 2px solid Highlight !important');
  });
});
