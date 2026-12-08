import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R739：画布面包屑导航图标钮补名并回到 24px', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/CanvasApp.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('返回顶层图标钮有可读名，不再是只有 title 的无名按钮', () => {
    const s = src();
    expect(s).toContain('aria-label={t(\'返回顶层模块\')}');
    expect(s).toContain('width: 24, height: 24, display: \'grid\'');
  });

  it('顶层名与各层面包屑按钮都不低于 24px', () => {
    const s = src();
    const crumb = s.slice(s.indexOf('子模块面包屑'), s.indexOf('输入面板浮层'));
    expect((crumb.match(/minHeight: 24/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(s).not.toContain('className="border-0 cursor-pointer px-1 py-0.5 rounded hover:opacity-80"');
  });
});
