import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/TitleBar.tsx'), 'utf8');

describe('R667ja：标题栏装饰图标全部隐藏', () => {
  it('菜单勾位/命令中心搜索/三颗窗钮图标均 aria-hidden', () => {
    const s = src();
    expect(s).toContain(`'')} aria-hidden="true" />`);
    expect(s).toContain('<span className="codicon codicon-search" aria-hidden="true" />');
    expect(s).toContain('<span className="codicon codicon-chrome-minimize" aria-hidden="true" />');
    const maxLine = s.split('\n').find((l) => l.includes('codicon-${maximized')) ?? '';
    expect(maxLine).toContain('aria-hidden="true"');
    expect(s).toContain('<span className="codicon codicon-chrome-close" aria-hidden="true" />');
    expect(s).not.toMatch(/<span className="codicon codicon-[a-z-]+" \/>/);
  });
});
