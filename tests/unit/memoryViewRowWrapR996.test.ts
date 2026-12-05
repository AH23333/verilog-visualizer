/**
 * R996：存储器内容行的位串宽度按 `8 * ceil(bits/4)` 算（8 位只给 16px），
 * 实际 8/16/32 位正文宽 50/99/199px，直接压在十进制与「编辑」钮上。
 * 修：位串 max-content 保整宽、maxWidth 100% 兜超长位宽，行允许 wrap；
 * 32 位弹窗放宽到 560，让桌面档单行放下 addr＋位串＋十进制＋编辑。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/MemoryViewModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R996 存储器内容行位串', () => {
  it('位串按内容宽度且超长可折', () => {
    expect(src).toContain("width: 'max-content', flex: '0 0 auto', maxWidth: '100%'");
    expect(src).toContain('overflowWrap: \'anywhere\', wordBreak: \'break-all\'');
    expect(src).not.toContain('8 * Math.max(1, Math.ceil(bits / 4))');
  });

  it('行可换行、32 位弹窗加宽', () => {
    expect(src).toContain('display: \'flex\', flexWrap: \'wrap\', alignItems: \'center\', gap: 8, rowGap: 4');
    expect(src).toContain('width: bits > 16 ? 560 : 420');
  });

  it('窄档位串独占第二行', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');
    expect(css).toContain('[data-mem-row] .mem-bin { order: 5; flex-basis: 100% !important; }');
    expect(src).toContain('className="mem-bin"');
    expect(src).toContain('className="mem-dec"');
    expect(src).toContain('className="mem-edit"');
  });
});
