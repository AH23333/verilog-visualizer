import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667hk：部件候选文件夹后缀走 i18n', () => {
  it('英文界面不再出现中文全角括号', () => {
    expect(read('src/components/SandboxFileBindingDialog.tsx')).toContain('t(\'{name}（{folder}/）\'');
    expect(read('src/i18n/en.ts')).toContain('\'{name}（{folder}/）\'');
  });
});
