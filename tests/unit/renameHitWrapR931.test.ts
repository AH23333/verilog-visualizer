import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/app/RenameReview.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R931：跨文件改名命中行窄档硬裁', () => {
  it('命中行改 pre-wrap + anywhere，280 档整行换行可见', () => {
    const s = source();
    expect(s).toContain("whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'");
  });

  it('命中行挂全文 title 兜底', () => {
    const s = source();
    expect(s).toContain('<div title={hit.text} style={{ whiteSpace: \'pre-wrap\'');
  });
});
