import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667ij：跨文件改名清单有窗语义', () => {
  it('浮窗 role=dialog 具名', () => {
    expect(read('src/app/RenameReview.tsx')).toContain('data-workbench-rename-review role="dialog" aria-label={t(\'跨文件改名确认\')}');
    expect(read('src/i18n/en.ts')).toContain('\'跨文件改名确认\'');
  });
});
