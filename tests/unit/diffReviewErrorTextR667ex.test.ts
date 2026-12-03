import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/DiffReviewCard.tsx'), 'utf8');

describe('R667ex：diff 审阅卡写回/删档失败统一 errorText', () => {
  it('两处都不再裸取 message/字符串', () => {
    const s = src();
    expect(s, '写回失败').toContain("t('写回失败：{msg}', { msg: errorText(err, 200) })");
    expect(s, '删档失败').toContain("t('删档失败：{msg}', { msg: errorText(err, 200) })");
    expect(s, '不再手写裁切').not.toContain('String((err as Error)?.message');
  });
});
