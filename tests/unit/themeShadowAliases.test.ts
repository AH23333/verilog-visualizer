/**
 * R497 P0-4（wb34）钉：影子令牌收编——
 * ide.css 引用的 6 颗 var(--ide- 与 --vscode- 前缀）此前从未在 themeTokens 别名层定义＝
 * 永远吃 ide.css 里的硬编码深色兜底，Light/hcDark 档出不可读控件（option 深底深字、
 * 浅档链接 hover 失效等）。本档把它们补进 LEGACY_ALIASES / VSCODE_ALIASES ＋
 * 新令牌 --vv-link-hover（dark＝原兜底搬家）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { LEGACY_ALIASES, VSCODE_ALIASES, buildThemeCss, THEME_TOKENS } from '../../src/app/themeTokens';

/** 影子名 → 别名层应指向的 --vv-* 真源（语义最近族——见 themeTokens 追记注释）。 */
const SHADOW_LEGACY: ReadonlyArray<readonly [string, string]> = [
  ['--ide-status-hover', '--vv-bg-list-hover'],
  ['--ide-chrome-border', '--vv-border-strong'],
  ['--ide-panel-bg', '--vv-bg-menu'],
  ['--ide-link-hover', '--vv-link-hover'],
  ['--ide-fg-dim', '--vv-fg-chrome-muted'],
];

describe('R497 P0-4：影子令牌别名层', () => {
  it('--ide-* 五颗影子令牌入 LEGACY_ALIASES（指向 --vv-* 真源）', () => {
    for (const [name, token] of SHADOW_LEGACY) {
      expect(LEGACY_ALIASES[name], `${name} 应在册`).toBe(token);
    }
  });
  it('--vscode-icon-startForeground 入 VSCODE_ALIASES（源文件运行图钉＝绿族）', () => {
    expect(VSCODE_ALIASES['--vscode-icon-startForeground']).toBe('--vv-fg-success');
  });
  it('--vv-link-hover 令牌在册（dark＝ide.css:1080 原兜底 #7cc4ff 搬家；light＝hover 加深蓝）', () => {
    expect(THEME_TOKENS['--vv-link-hover'].dark).toBe('#7cc4ff');
    expect(THEME_TOKENS['--vv-link-hover'].light).toBe('#0258a8');
  });
  it('buildThemeCss 真吐这六行别名（注入层带得动——光在册不吐等于没修）', () => {
    const css = buildThemeCss();
    for (const [name] of SHADOW_LEGACY) {
      expect(css.includes(`${name}: var(`), `css 含 ${name}`).toBe(true);
    }
    expect(css.includes('--vscode-icon-startForeground: var(')).toBe(true);
  });
  it('ide.css 确有消费点（钉不是悬空账）', () => {
    const css = readFile('src/app/ide.css');
    for (const [name] of SHADOW_LEGACY) {
      expect(css.includes(`var(${name}`), `ide.css 消费 ${name}`).toBe(true);
    }
    expect(css.includes('var(--vscode-icon-startForeground')).toBe(true);
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
