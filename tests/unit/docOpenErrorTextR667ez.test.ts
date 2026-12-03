import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/doc/DocApp.tsx'), 'utf8');

describe('R667ez：文档打开失败两条腿统一 errorText', () => {
  it('桥异常与宿主拒绝都压成一行，⛔ 手写 slice', () => {
    const s = src();
    expect(s, '桥异常').toContain('setOpenErr(errorText(e, 180));');
    expect(s, '宿主拒绝').toContain('setOpenErr(errorText(why, 180));');
    expect(s, '不再手写裁切').not.toContain('String((e as Error)?.message || e).slice(0, 180)');
  });
});
