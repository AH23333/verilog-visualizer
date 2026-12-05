/** R949：280 档长键位把快捷键表撑出表体；宽档又不能跟着折行。 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');

describe('R949：长键位只在窄档按加号换行', () => {
  it('kbd 按 + 分词插 wbr，宽档隐藏 wbr、窄档放开', () => {
    const tsx = readFileSync(join(REPO, 'src/app/KeybindingsView.tsx'), 'utf8').replace(/\r\n/g, '\n');
    const css = readFileSync(join(REPO, 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');
    expect(tsx).toContain("r.keys.split('+').map((part, i, all) => (");
    expect(tsx).toContain('<wbr />');
    expect(css).toContain('.ide-kb-col-keys kbd wbr { display: none; }');
    expect(css).toMatch(/@container ide-kb \(max-width: 472px\) \{[\s\S]*?\.ide-kb-table \.ide-kb-col-keys kbd wbr \{ display: inline; \}/);
  });
});
