/** R944：280 档问题行复制钮只有 20.2×24，宽度低于 24px 目标。 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');

describe('R944：问题行复制钮目标尺寸', () => {
  it('复制钮撑到 24×24 且图标居中', () => {
    const css = readFileSync(join(REPO, 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');
    expect(css).toMatch(/\.vv-bp-row-copy \{[^}]*justify-content: center;[^}]*min-width: 24px;[^}]*min-height: 24px;[^}]*\}/);
  });
});
