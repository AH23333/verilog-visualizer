/**
 * R924：逐块 diff 审阅卡的块头只渲染 headLine（80 字上限），280/800 档卡宽 294，
 * 块头 span 只有 278px、scrollWidth 514，省略号吞掉半行且没有 title——悬停读不到被截的代码。
 * 修：块头 span 挂 title={headLine || t('（空行块）')}。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const tsx = readFileSync(resolve(process.cwd(), 'src/app/DiffReviewCard.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R924：diff 块头截断补全', () => {
  it('块头 span 挂完整 headLine', () => {
    expect(tsx).toContain("title={hunk.headLine || t('（空行块）')}");
  });
});
