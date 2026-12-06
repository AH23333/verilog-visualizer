import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');

describe('R667fb：新窗口/初始化失败收成单句', () => {
  it('新窗口仍走 errorText；初始化改走人话翻译', () => {
    const s = src();
    expect(s, '新窗口').toContain("t('新窗口起不来：{msg}', { msg: errorText(e, 200) })");
    expect(s, '初始化').toContain('const fail = initProjectFailure(errorText(e, 1000));');
    expect(s, '初始化').toContain("t('初始化没成：{msg}', { msg: fail.message })");
    expect(s, '初始化').not.toContain("t('初始化没成：{msg}', { msg: errorText(e, 200) })");
  });
});
