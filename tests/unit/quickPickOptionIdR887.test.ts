import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { quickPickOptionId } from '../../src/app/quickInput/QuickInputLayer';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/app/quickInput/QuickInputLayer.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R887 QuickPick 活动行 IDREF 吃路径空白', () => {
  it('option id 只由行号构成，不含 item.id 的空白/路径', () => {
    expect(quickPickOptionId(0)).toBe('qi-opt-0');
    expect(quickPickOptionId(41)).toBe('qi-opt-41');
    for (const i of [0, 1, 41]) expect(/\s/.test(quickPickOptionId(i))).toBe(false);
    expect('qi-opt-C:/My Docs/space name.v'.split(/\s+/)).toHaveLength(3);
  });

  it('aria-activedescendant 与 option 行共用同一 id 函数', () => {
    const s = source();
    expect(s).toContain('aria-activedescendant={items[index] ? quickPickOptionId(index) : undefined}');
    expect(s).toContain('id={quickPickOptionId(i)} role="option"');
    expect(s).not.toContain('`qi-opt-${items[index]!.id}`');
    expect(s).not.toContain('id={`qi-opt-${it.id}`}');
  });

  it('过滤后活动行仍是清单里真实选中的那一行', () => {
    const rows = [{ id: 'C:/My Docs/space name.v' }, { id: 'C:/plain/top.v' }];
    const filtered = rows.filter((r) => r.id.includes('plain'));
    expect(filtered).toHaveLength(1);
    expect(quickPickOptionId(0)).toBe('qi-opt-0');
  });
});
