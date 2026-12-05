/**
 * R932：英文界面下 View 菜单 29 项最长约 350px，320/280 档标题栏下拉仍固定下限 240、
 * 无上限——菜单右缘 354/314 越过视口，末段「移入下一组」等项和键位列被裁到屏外。
 * 修：下拉 max-width 收到视口内；行题单独成 span，可缩可省略并带 title。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const tsx = readFileSync(resolve(process.cwd(), 'src/app/TitleBar.tsx'), 'utf8').replace(/\r\n/g, '\n');
const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R932：标题栏下拉窄档不出视口', () => {
  it('下拉有视口上限且计边', () => {
    expect(css).toContain('max-width: calc(100vw - 8px);');
    expect(css).toContain('box-sizing: border-box;');
  });

  it('菜单行题可缩省略并带完整 title', () => {
    expect(tsx).toContain('<span className="tb-menu-label" title={entry.label}>{entry.label}</span>');
    expect(css).toContain('.tb-menu-label { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }');
  });
});
