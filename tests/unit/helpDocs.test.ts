import { describe, expect, it } from 'vitest';
import { addHeadingIds, HELP_DOCS, helpDocOf, tidyHelpHtml } from '../../src/app/helpDocs';

describe('帮助文档随前端包内嵌（⛔ 当前工程目录）', () => {
  it('使用指南正文来自 docs/USER_GUIDE.md，且确实装进了包', () => {
    expect(HELP_DOCS['getting-started'].source).toBe('docs/USER_GUIDE.md');
    expect(HELP_DOCS['getting-started'].body.length).toBeGreaterThan(5000);
    expect(HELP_DOCS['getting-started'].body).toContain('# 用户指南 / User Guide');
  });

  it('README 正文来自根 README.md，且确实装进了包', () => {
    expect(HELP_DOCS.readme.source).toBe('README.md');
    expect(HELP_DOCS.readme.body.length).toBeGreaterThan(5000);
    expect(HELP_DOCS.readme.body).toContain('Verilog Visualizer');
  });

  it('参数坏值/旧布局回落使用指南，readme 认得出', () => {
    expect(helpDocOf('readme')).toBe(HELP_DOCS.readme);
    expect(helpDocOf(undefined)).toBe(HELP_DOCS['getting-started']);
    expect(helpDocOf('bogus')).toBe(HELP_DOCS['getting-started']);
  });

  it('渲染前摘掉离线碎图、相对链接改指 GitHub 同仓', () => {
    const html = '<p align="center"><img src="./x.png" alt="x"></p><p><a href="./docs/USER_GUIDE.md">指南</a></p>';
    const tidy = tidyHelpHtml(html);
    expect(tidy).not.toContain('<img');
    expect(tidy).not.toContain('<p align="center"></p>');
    expect(tidy).toContain('href="https://github.com/AH23333/verilog-visualizer/blob/agent/docs/USER_GUIDE.md"');
  });

  it('标题补 GitHub 同款 id，USER_GUIDE 目录的 #中文--english 点得动', () => {
    const html = '<h2>编译模式 / Compile Mode</h2><h3>部件与绑定 / Parts &amp; Bindings</h3>';
    const withIds = addHeadingIds(html);
    expect(withIds).toContain('<h2 id="编译模式--compile-mode">');
    expect(withIds).toContain('<h3 id="部件与绑定--parts--bindings">');
  });
});
