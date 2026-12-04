import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/SearchView.tsx'), 'utf8');

describe('R667jq：搜索视图实时播报', () => {
  it('错误 alert；搜索中、结果摘要、替换读数均 status', () => {
    const s = src();
    expect(s).toContain('data-workbench-search-error role="alert"');
    expect(s).toContain('data-workbench-search-summary role="status" aria-live="polite"');
    expect(s).toContain('data-workbench-replace-note role="status" aria-live="polite"');
    // R667su：过去还有一条无锚点的 <p class=ide-search-note role=status>，
    // 现在所有播报句都带 data-workbench-* 锚（提示/过期/替换/摘要各归各），
    // 旧断言「存在无锚点 status」反而会逼出重复播报，删钉。
    expect(s).not.toMatch(/<p className="ide-search-note" role="status"/);
  });
});
