import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667eq：搜索失败与终端两处门槛失败收成单句', () => {
  it('搜索失败带原因', () => {
    expect(read('src/app/SearchView.tsx')).toContain("t('搜索没能跑起来：{msg}', { msg: session.error })");
  });

  it('终端启用/启动失败带原因', () => {
    const s = read('src/app/TerminalPanel.tsx');
    expect(s, '启用失败').toContain("t('启用终端失败：{msg}', { msg: enableErr })");
    expect(s, '启动失败').toContain("t('终端起不来：{msg}', { msg: err })");
  });
});
