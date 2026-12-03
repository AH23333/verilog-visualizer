import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/UnifiedTree.tsx'), 'utf8');

describe('R667et：工程树错误文本统一走共享 errorText', () => {
  it('私有 why 退役，目录读失败与批量半边脸都走共享裁切', () => {
    const s = src();
    expect(s, '不再就地复制一份').not.toContain('const why =');
    expect(s, '目录读失败单句').toContain("t('此目录没能读出来：{msg}', { msg: errorText(e) })");
    expect(s, '半边脸照带原因').toContain('partials.push(`${name}：${errorText(e)}`)');
    expect(s, '全败脸照带原因').toContain('failures.push(`${name}：${errorText(e)}`)');
  });
});
