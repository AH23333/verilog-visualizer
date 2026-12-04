import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R851：搜索结果文件组折叠钮的点击地板抬到 24×24', () => {
  it('宽高 24 且不参与收缩', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');
    expect(css).toMatch(/\.ide-search-file-fold \{[^}]*width: 24px; height: 24px;[^}]*flex: none;/s);
  });
});
