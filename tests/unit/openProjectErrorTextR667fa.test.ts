import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667fa：双壳打开工程失败统一 errorText', () => {
  it('首页与编辑器壳都走共享裁切，{msg} 单句', () => {
    expect(read('src/app/Home.tsx')).toContain("t('打开工程没成：{msg}', { msg: errorText(e, 200) })");
    expect(read('src/app/IdeShell.tsx')).toContain("t('打开工程没成：{msg}', { msg: errorText(e, 200) })");
  });
});
