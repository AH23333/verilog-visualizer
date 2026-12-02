/**
 * R666u（c18）：标题栏菜单下拉视口闸——矮屏 View 根廿三颗不再截死。
 * 定罪：.tb-dropdown 无 max-height/overflow（737px 高对 600 视口＝底段够不着；
 * ContextMenu 视口夹紧先例同治，此面独漏）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(__dirname, '..', '..', 'src', 'app', 'ide.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R666u（c18）：下拉视口闸三钉', () => {
  it('① .tb-dropdown 块带 max-height（100vh 减顶栏账）', () => {
    const blk = css.slice(css.indexOf('.tb-dropdown {'), css.indexOf('}', css.indexOf('.tb-dropdown {')));
    expect(blk, '① max-height 在册').toMatch(/max-height:\s*calc\(100vh\s*-\s*44px\)/);
    expect(blk, '① overflow-y 自滚').toMatch(/overflow-y:\s*auto/);
  });

  it('② 闸独享——44px 账只住 .tb-dropdown（⛔ 渗别的面上屏）', () => {
    const hits = css.match(/max-height:\s*calc\(100vh\s*-\s*44px\)/g) ?? [];
    expect(hits.length, '② 闸数＝1（ContextMenu 是 utility 类另一套皮，本批零碰）').toBe(1);
  });

  it('③ 账形——44px＝顶栏 31＋margin 5＋下缘 8（注释在场⛔ 裸数漂）', () => {
    expect(css, '③ 账注释在册').toMatch(/顶栏高≈31/);
  });
});
