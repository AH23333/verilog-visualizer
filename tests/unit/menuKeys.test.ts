/**
 * 4-③ 菜单全键盘面钉族：
 *  ① nextMenuIndex 纯算子（循环/到边/空表/未进菜单的方向落点）；
 *  ② ContextMenu 接线钉（开＝焦点进首项〔input 优先 ⛔ 抢 autoFocus〕・↑↓/Home/End 走项・
 *     输入行不抢键・关＝焦点还原）——这颗件是全仓所有菜单面的共享件
 *     （ExplorerOps/IdeShell/TabMenu/CanvasApp/SandboxCanvas 同吃一颗）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nextMenuIndex } from '../../src/components/menuKeys';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

describe('menuKeys ①：nextMenuIndex 纯算子', () => {
  it('↓ 步进＋回卷；↑ 步进＋回卷', () => {
    expect(nextMenuIndex(3, 0, 'ArrowDown')).toBe(1);
    expect(nextMenuIndex(3, 2, 'ArrowDown'), '尾再 ↓＝回首').toBe(0);
    expect(nextMenuIndex(3, 1, 'ArrowUp')).toBe(0);
    expect(nextMenuIndex(3, 0, 'ArrowUp'), '首再 ↑＝回尾').toBe(2);
  });
  it('焦点还没进菜单（cur=-1）：↓ 落首、↑ 落尾（方向感直觉）', () => {
    expect(nextMenuIndex(4, -1, 'ArrowDown')).toBe(0);
    expect(nextMenuIndex(4, -1, 'ArrowUp')).toBe(3);
  });
  it('Home/End 到边（cur 在哪都一样）', () => {
    expect(nextMenuIndex(5, 2, 'Home')).toBe(0);
    expect(nextMenuIndex(5, -1, 'Home')).toBe(0);
    expect(nextMenuIndex(5, 2, 'End')).toBe(4);
  });
  it('空表恒 -1（⛔ 摸空气）；单颗恒 0', () => {
    expect(nextMenuIndex(0, -1, 'ArrowDown')).toBe(-1);
    expect(nextMenuIndex(0, 0, 'End')).toBe(-1);
    expect(nextMenuIndex(1, 0, 'ArrowDown')).toBe(0);
    expect(nextMenuIndex(1, 0, 'ArrowUp')).toBe(0);
  });
});

describe('menuKeys ②：ContextMenu 接线钉', () => {
  const cm = readFile('src/components/ContextMenu.tsx');
  it('开＝焦点进首颗可用项（input 优先——rename 菜单的 autoFocus ⛔ 被抢）', () => {
    expect(cm).toContain("root.querySelector('input') ?? root.querySelector('button:not([disabled])')");
    expect(cm, '焦点已在菜单内＝不动（⛔ 每拍抢）').toContain('if (!ae || !root.contains(ae)) {');
  });
  it('↑/↓/Home/End 走可用项（跳过 disabled＝选择器本身滤）＋输入行不抢键', () => {
    expect(cm).toContain("nextMenuIndex(btns.length, btns.indexOf(cur as HTMLElement), e.key)");
    expect(cm).toContain("querySelectorAll<HTMLElement>('button:not([disabled])')");
    expect(cm, '输入行里↑↓＝文本光标').toContain("cur.tagName === 'INPUT'");
    expect(cm).toContain('e.preventDefault();');
  });
  it('关＝焦点还给打开前的元素（还在才还——已卸载＝算了）', () => {
    // R587 随动改口：还焦点带 preventScroll＝⛔ 关菜单那一拍顺手把宿主（树/画布）滚一段。
    // ⚠ 同文件那颗 ↑↓ 走项臂（`btns[next].focus()`）**照旧不加**——菜单本体 overflowY:auto，
    //   加了就选不见长菜单下面的项（这条取舍由 tests/unit/floatPlacement.test.ts ③ 钉住）。
    expect(cm).toContain('if (prev && document.contains(prev)) prev.focus({ preventScroll: true });');
    expect(cm, '↑↓ 走项那臂必须保留自滚能力').toContain('btns[next].focus();');
  });
});
