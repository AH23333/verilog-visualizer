/** R945：280 档设置分类横条只能触控板横滚，普通鼠标到不了 Keyboard Shortcuts。 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');

describe('R945：设置分类横条鼠标滚轮', () => {
  it('纵向滚轮翻成 scrollLeft，滚到边不吞事件', () => {
    const tsx = readFileSync(join(REPO, 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(tsx).toContain("addEventListener('wheel', onWheel, { passive: false })");
    expect(tsx).toContain('el.scrollWidth <= el.clientWidth + 1');
    expect(tsx).toContain('el.scrollLeft += e.deltaY');
    expect(tsx).toContain('if (el.scrollLeft !== before) e.preventDefault()');
    expect(tsx).toContain('ref={catsRef}');
  });
});
