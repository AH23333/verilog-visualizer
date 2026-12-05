/**
 * R920：280/320 档标题栏菜单条只剩 102/142px，8 根菜单共 512px 被 overflow 裁掉；
 * 滚动条被藏起来，鼠标滚轮落在标题栏不会横滚＝「选择/查看/…/帮助」鼠路到不了。
 * 修：纵向滚轮翻译成 scrollLeft（仅横溢时），并在横溢且未到尾巴时给右缘渐隐。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const tsx = readFileSync(resolve(process.cwd(), 'src/app/TitleBar.tsx'), 'utf8').replace(/\r\n/g, '\n');
const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R920：标题栏菜单鼠路横滚', () => {
  it('滚轮只在横溢时翻译成 scrollLeft', () => {
    expect(tsx).toContain("el.addEventListener('wheel', onWheel, { passive: false });");
    expect(tsx).toContain('if (el.scrollWidth <= el.clientWidth) return;');
    expect(tsx).toContain('el.scrollLeft = before + e.deltaY;');
    expect(tsx).toContain("el.dataset.overflow = el.scrollWidth > el.clientWidth ? '1' : '0';");
  });

  it('横溢且未到尾巴才渐隐', () => {
    expect(css).toContain('.tb-left[data-overflow="1"]:not([data-at-end="1"])');
    expect(css).toContain('mask-image: linear-gradient(to right, #000 calc(100% - 14px), transparent);');
  });
});
