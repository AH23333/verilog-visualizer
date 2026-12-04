import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667vu：行内改名开框即全选旧名', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8');

  it('文件行与文件夹行输入框都按焦点全选', () => {
    const hits = src.match(/onFocus=\{\(e\) => e\.currentTarget\.select\(\)\}/g) ?? [];
    expect(hits.length).toBe(2);
  });
});
