import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1014：窄档设置分类条溢出提示', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

  it('顶部横条右端渐隐，尾部留出 18px 可滚余量', () => {
    expect(css).toContain('padding-right: 18px !important;');
    expect(css).toContain('scroll-padding-right: 18px;');
    expect(css).toContain('mask-image: linear-gradient(to right, #000 calc(100% - 18px), transparent 100%)');
  });

  it('渐隐与留白只服务窄档横条，宽屏左栏不摘分类', () => {
    const narrow = css.slice(css.indexOf('@media (max-width: 460px)'), css.indexOf('.ide-settings-pane [data-testid=\'settings-panel\']'));
    expect(narrow).toContain('data-workbench-settings-cats');
    expect(css).toContain('.ide-settings-pane [data-workbench-settings-cats] { flex: none; width: 132px; overflow-y: auto; }');
  });
});
