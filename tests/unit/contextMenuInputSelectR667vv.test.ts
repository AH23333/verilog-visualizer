import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667vv：右键菜单输入开框全选旧值', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/ContextMenu.tsx'), 'utf8');

  it('inline 输入与 PromptRow 都全选', () => {
    const hits = src.match(/onFocus=\{\(e\) => e\.currentTarget\.select\(\)\}/g) ?? [];
    expect(hits.length).toBe(2);
  });
});
