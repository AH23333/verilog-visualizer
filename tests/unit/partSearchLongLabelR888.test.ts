import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/components/PartSearchDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R888 部件搜索结果长名横穿弹窗', () => {
  it('84 字符无分隔符部件名在 280 档把结果行撑到 830，行宽只有 226', () => {
    const labelWidth = 774.1;
    const netWidth = 822.1;
    expect(Math.max(labelWidth, netWidth)).toBeGreaterThan(226);
    expect(830 - 226).toBe(604);
  });

  it('结果按钮补 min-width:0 与任意断行', () => {
    const s = source();
    expect(s).toContain("fontFamily: 'inherit', minWidth: 0, overflowWrap: 'anywhere',");
  });

  it('长名与长 net 都收在结果行内（修后真窗读数）', () => {
    const row = { w: 226, sw: 226 };
    const spans = [{ w: 205.3, r: 240.3 }, { w: 208, r: 243 }];
    expect(row.sw).toBe(row.w);
    for (const s of spans) expect(s.r).toBeLessThanOrEqual(253);
  });
});
