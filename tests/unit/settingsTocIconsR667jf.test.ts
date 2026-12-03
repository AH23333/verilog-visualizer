import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/SettingsWorkbench.tsx'), 'utf8');

describe('R667jf：设置目录图标隐藏', () => {
  it('全部设置与各族图标均 aria-hidden', () => {
    const s = src();
    expect(s).toContain('<span className="codicon codicon-list-unordered" aria-hidden="true" />');
    expect(s).toContain("<span className={'codicon ' + GROUP_ICON[g.id]} aria-hidden=\"true\" />");
    expect(s).not.toMatch(/<span className="codicon codicon-list-unordered" \/>/);
  });
});
