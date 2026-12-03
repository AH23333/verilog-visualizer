import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667es：状态栏与终端面板的本地 why 退役', () => {
  it('两份源码不再声明私有 why，失败读数统一走 errorText', () => {
    const sb = read('src/app/StatusBar.tsx');
    expect(sb, '状态栏不再私有裁切').not.toContain('const why =');
    expect(sb, '状态栏读数走共享').toContain('setReadErr(errorText(e))');

    const term = read('src/app/TerminalPanel.tsx');
    expect(term, '终端不再私有裁切').not.toContain('const why =');
    expect(term, '启用失败走共享').toContain('setEnableErr(errorText(e));');
  });
});
