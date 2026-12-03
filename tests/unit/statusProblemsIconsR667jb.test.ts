import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/StatusBar.tsx'), 'utf8');

describe('R667jb：状态栏问题计数图标隐藏', () => {
  it('错误/警告图标 aria-hidden，计数仍由 aria-label 报出', () => {
    const s = src();
    expect(s).toContain('<span className="codicon codicon-error" aria-hidden="true" />');
    expect(s).toContain('<span className="codicon codicon-warning" aria-hidden="true" />');
    expect(s).not.toMatch(/<span className="codicon codicon-(error|warning)" \/>/);
  });
});
