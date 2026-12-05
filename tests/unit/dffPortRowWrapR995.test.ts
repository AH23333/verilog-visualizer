/**
 * R995：DFF 端口行窄档折行时极性下拉保持浏览器默认 212px，280 档把「1 位」挤到
 * 第三行，行高从 35 涨到 91.5，内容区 71px 只露 0.77 行。
 * 修：下拉 `flex:1 1 120px; min-width:0; max-width:212` 可缩，行间距 8→4；
 * 280/320 行高回到 67，位宽说明不再单独占第三行；完整极性仍由 title 兜底。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/DffPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R995 DFF 端口行窄档密度', () => {
  it('极性下拉可缩且有上限', () => {
    expect(src).toContain("flex: '1 1 120px', minWidth: 0, maxWidth: 212");
  });

  it('行间距与完整极性提示', () => {
    expect(src).toContain('gap: 8, rowGap: 4');
    expect(src).toContain("title={high[c.key] ? t('高有效 ↑') : t('低有效 ↓（画上带横线）')}");
  });
});
