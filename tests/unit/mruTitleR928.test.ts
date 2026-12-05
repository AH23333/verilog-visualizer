import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/app/MruOverlay.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R928：Ctrl+Tab 切换器长标题截断后无全名', () => {
  it('MRU 标题 span 挂完整 title，省略号布局不变', () => {
    const s = source();
    expect(s).toContain('<span className="ide-mru-title" title={it.title}>{it.title}</span>');
  });

  it('屏外播报仍念选中项全名，不依赖视觉 tooltip', () => {
    const s = source();
    expect(s).toContain("t('切换到：{title}', { title: items[index].title })");
  });
});
