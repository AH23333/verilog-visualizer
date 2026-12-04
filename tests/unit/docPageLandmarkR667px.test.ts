import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667px：独立文档页有主地标与一级标题', () => {
  it('doc.html 用 main 包住 #root，并带视觉隐藏 h1', () => {
    const s = readFileSync(resolve(process.cwd(), 'doc.html'), 'utf8');
    expect(s).toContain('<main id="vv-doc-main" aria-label="电路文档"');
    expect(s).toContain('<h1 class="vv-sr-only">电路文档</h1>');
    expect(s.indexOf('<main')).toBeLessThan(s.indexOf('<div id="root">'));
    expect(s.indexOf('</main>')).toBeGreaterThan(s.indexOf('<div id="root">'));
  });
});
