import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667ht：内部电路面包屑具名', () => {
  it('每层报「返回第 N 层」并标当前层', () => {
    const s = read('src/components/SandboxExpandModal.tsx');
    expect(s).toContain('返回第 {n} 层「{name}」');
    expect(s).toContain("aria-current={i === stack.length - 1 ? 'page' : undefined}");
    expect(read('src/i18n/en.ts')).toContain('\'返回第 {n} 层「{name}」\'');
  });
});
