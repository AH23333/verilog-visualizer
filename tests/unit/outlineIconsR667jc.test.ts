import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/OutlineView.tsx'), 'utf8');

describe('R667jc：大纲三颗装饰图标隐藏', () => {
  it('排序/跟随/族图标均 aria-hidden，按钮各有可读名', () => {
    const s = src();
    expect(s).toContain('<span className="codicon codicon-sort-precedence" aria-hidden="true" />');
    expect(s).toMatch(/codicon-eye-closed'\)\} aria-hidden="true"/);
    expect(s).toMatch(/codicon-symbol-module'\)\} aria-hidden="true"/);
    expect(s).not.toMatch(/<span className="codicon codicon-sort-precedence" \/>/);
  });
});
