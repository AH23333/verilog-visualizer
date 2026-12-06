import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R1040：搜索与终端失败统一错误卡', () => {
  it('搜索失败走 IdeError', () => {
    expect(read('src/app/SearchView.tsx')).toContain('<IdeError error={session.error} context="explorer" title={t(\'搜索没能跑起来\')} compact data-workbench-search-error="" />');
  });

  it('终端启用/启动失败走同一张错误卡', () => {
    const s = read('src/app/TerminalPanel.tsx');
    expect(s, '启用失败').toContain('<IdeError error={enableErr} context="problem" title={t(\'启用终端失败\')} compact data-workbench-terminal-enable-error="" />');
    expect(s, '启动失败').toContain('<IdeError error={err} context="problem" title={t(\'终端起不来\')} compact />');
  });
});
