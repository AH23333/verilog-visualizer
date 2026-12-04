import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667nj：文档打开失败可被读屏播报', () => {
  it('整页文档打开失败脸是 alert', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/doc/DocApp.tsx'), 'utf8');
    const i = src.indexOf('data-doc-open-error');
    expect(src.slice(i - 120, i)).toContain('role="alert"');
  });
});
