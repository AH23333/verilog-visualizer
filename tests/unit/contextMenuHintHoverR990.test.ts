/**
 * R990：右键菜单行悬停/键盘聚焦时，行底换成 `--ide-list-hover`（真窗 #333），
 * 快捷键提示仍是 `--text-muted`（#828294）＝3.35:1，低于 4.5。
 * 修：提示块带 `data-ctx-hint`，由 `paintItem` 跟行色一起切：
 * 普通态 `--text-secondary`（#8b8b9a 压 #1f1f1f＝5.29），悬停/聚焦 `--text`（≈9.5）。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/ContextMenu.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R990 右键菜单快捷键提示的悬停对比度', () => {
  it('提示块有稳定选择器，普通态用次级色', () => {
    expect(src).toContain('<span data-ctx-hint=""');
    expect(src).toContain("color: 'var(--text-secondary)', fontSize: 'var(--fs-xs)'");
  });

  it('paintItem 同步切换提示块颜色', () => {
    expect(src).toContain("const hint = el.querySelector<HTMLElement>('[data-ctx-hint]');");
    expect(src).toContain('hint.style.color = on');
    expect(src).toContain("? (item.danger ? 'var(--danger-hover)' : 'var(--text)')");
    expect(src).toContain(": item.danger ? 'var(--danger)' : item.disabled ? 'var(--text-muted)' : 'var(--text-secondary)';");
  });
});
