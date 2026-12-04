import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mn：命令面板输入焦点环', () => {
  it('输入清零 outline 后有 focus-visible 替代环', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8');
    expect(s).toContain('.vv-palette [cmdk-input]:focus-visible');
    expect(s).toContain('outline-offset: -2px');
  });
});
