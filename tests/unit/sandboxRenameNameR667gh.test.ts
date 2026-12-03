import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667gh：文件行改名铅笔报出文件名', () => {
  it('图标钮有具体可读名，不只 title=重命名', () => {
    expect(read('src/components/SandboxFileTree.tsx')).toContain('aria-label={t(\'重命名「{name}」\', { name: f.name })}');
    expect(read('src/i18n/en.ts')).toContain('\'重命名「{name}」\'');
  });
});
