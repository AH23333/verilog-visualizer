/** R943：280 档工作台壳里画布工具条被活动栏挤窄，「Recompile」钮被自身滚动容器裁掉 14px。 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');

describe('R943：窄壳重编译钮裁字', () => {
  it('≤300px 且是工作台壳时收掉重编译图标，独立画布不受影响', () => {
    const css = readFileSync(join(REPO, 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');
    expect(css).toMatch(/@media \(max-width: 300px\) \{[\s\S]*?body\[data-ide-shell='1'\] \[data-testid='source-recompile'\] svg \{ display: none; \}[\s\S]*?\n\}/);
  });
});
