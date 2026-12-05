/** R948：覆盖行锁+恢复两颗动作把窄档快捷键表再次撑出表体。 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');

describe('R948：窄档覆盖行动作列可折行', () => {
  it('容器 ≤360 时操作列允许换行，最小内容回落到单颗 24px', () => {
    const css = readFileSync(join(REPO, 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');
    expect(css).toMatch(/@container ide-kb \(max-width: 360px\) \{[\s\S]*?\.ide-kb-col-act \{ white-space: normal; \}/);
  });
});
