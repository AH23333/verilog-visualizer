/**
 * R358／#202 闸：欢迎页照 VS Code 欢迎页重排（用户反馈「你还是没按照我说的参考 vscode」后的整改刀）。
 * 现读对照真实 VS Code Get Started 页，钉四面：
 *  ① **左对齐两栏**（左＝「开始」＋「最近工程」，右＝工程内容卡）——退役旧的居中卡片流
 *    （用户不满意的那套：h1/hero/卡全部居中堆叠＝欢迎页长得像落地页而⛔ IDE 的 Get Started）；
 *  ② 「开始」＝VS Code Start 节：图标＋文字的**链接行列表**（.wrow・hover 淡底）——退役渐变大按钮
 *    （.btn-primary/.btn-ghost：那两颗是「应用官网」的按钮语言，⛔ IDE 的欢迎页语言）；
 *  ③ 「最近」＝VS Code Recent 节：主行念**工程名**（basename），整串路径是次行 muted 小字
 *    （⛔ 拿整串路径当名字念）；
 *  ④ 锚的连续性：R355-R357 的 data-home-* 锚在重排后一颗不少（搬进两栏结构里，而⛔ 借重排偷删）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `R358 文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8');
};

describe('R358／#202：欢迎页照 VS Code 欢迎页（左对齐两栏・链接行・最近念工程名）', () => {
  const home = read('src/app/Home.tsx');
  const appHtml = read('app.html');

  it('① 左对齐两栏：welcome-cols 双列（左＝开始/最近，右＝内容卡），窄屏退化单栏', () => {
    expect(home, '两栏容器').toContain('className="welcome-cols" data-home-cols');
    expect(home, '左栏（Start/Recent 列）').toContain('className="welcome-left" data-home-col-start');
    expect(home, '右栏（内容卡）').toContain('className="welcome-right" data-home-col-content');
    expect(home, '标题区（h1＋sub 在两栏之上、左对齐）').toContain('className="welcome-head"');
    expect(appHtml, '两栏 grid').toContain('grid-template-columns: minmax(280px, 340px) 1fr;');
    expect(appHtml, '窄屏退化单栏').toMatch(/@media \(max-width: 860px\) \{ \.welcome-cols \{ grid-template-columns: 1fr; gap: 28px; \} \}/);
  });

  it('② 「开始」节＝链接行列表（VS Code Start 形）：图标＋文字・wrow 行・退役渐变大按钮', () => {
    expect(home, '节标题「开始」').toContain("{t('开始')}");
    expect(home, '主行（打开工程文件夹…）是 wrow 链接行').toContain('className="wrow wrow-primary" data-home-open-folder');
    expect(home, '次行（重开当前工程目录）是 wrow').toContain('className="wrow" data-home-reopen-root');
    expect(home, '工作台行是 wrow').toContain('className="wrow" data-home-workbench');
    expect(home, 'lucide 图标真用上（⛔ 光有 CSS 没有图标）').toContain("FolderOpen size={16}");
    // 退役反钉：旧 .btn-primary/.btn-ghost/.hero 形态再回来＝这把尺红（「应用官网按钮」语言⛔ 回潮）。
    expect(home.includes('btn-primary'), '旧 .btn-primary 大按钮回潮——「开始」节该是链接行').toBe(false);
    expect(home.includes('btn-ghost'), '旧 .btn-ghost 回潮').toBe(false);
    expect(appHtml.includes('.btn-primary'), '旧 .btn-primary 样式残留在观感表里（死 CSS）').toBe(false);
  });

  it('③ 「最近」行念工程名（basename）＋整串路径是次行 muted 小字', () => {
    expect(home, 'basename helper 在场').toContain('const baseName = (p: string) => p.split(/[\\\\/]/).filter(Boolean).pop() || p;');
    expect(home, '主行念工程名').toContain('<span className="recent-name">{baseName(r)}</span>');
    expect(home, '次行念整串路径').toContain('<span className="recent-path">{r}</span>');
    expect(appHtml, '路径行 muted 小字＋整串可见').toContain('.recent-path {');
    expect(appHtml).toContain('overflow-wrap: anywhere;');
  });

  it('④ 锚的连续性：R355-R357 的 data-home-* 锚在重排后一颗不少', () => {
    for (const anchor of [
      'data-home-cols', 'data-home-col-start', 'data-home-col-content',
      'data-home-hero', 'data-home-open-folder', 'data-home-reopen-root', 'data-home-workbench',
      'data-home-recent', 'data-home-recent-item',
      'data-home-config', 'data-home-root', 'data-home-count', 'data-home-more', 'data-home-truncated', 'data-home-list-error',
    ]) {
      expect(home.includes(anchor), `重排把锚弄丢了：${anchor}`).toBe(true);
    }
  });
});
