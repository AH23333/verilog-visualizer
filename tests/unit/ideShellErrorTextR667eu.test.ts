import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');

describe('R667eu：编辑器壳的本地 why 退役与两处剪贴板/另存为句收口', () => {
  it('私有 why 删除，七个失败臂走共享 errorText', () => {
    const s = src();
    expect(s, 'helper 不再声明').not.toContain('const why =');
    expect(s, '读数三态').toContain('const w = errorText(e);');
    expect(s, '配置读取').toContain('setCfgErr(errorText(e))');
    expect(s, '侧栏清单两臂').toContain('setSideErr(errorText(e))');
  });

  it('剪贴板读取与另存为失败都是单句，宿主失职句也过 t()', () => {
    const s = src();
    expect(s, '剪贴板单句').toContain("t('没能读出剪贴板：{msg}', { msg: errorText(err) })");
    expect(s, '另存为单句').toContain("t('另存为没写成：{msg}', { msg: errorText(e) })");
    expect(s, '落点缺席句不再裸拼中文').toContain("t('宿主回了\"没取消\"却没交出落点（这一发没写成，不算用户取消）')");
  });
});
