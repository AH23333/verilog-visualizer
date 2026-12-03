import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');

describe('R667fb：新窗口/初始化失败收成 errorText 单句', () => {
  it('两处都不再手写 String(message).slice(200)', () => {
    const s = src();
    expect(s, '新窗口').toContain("t('新窗口起不来：{msg}', { msg: errorText(e, 200) })");
    expect(s, '初始化').toContain("t('初始化没成：{msg}', { msg: errorText(e, 200) })");
  });
});
