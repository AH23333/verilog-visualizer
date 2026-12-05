/** R946：280/320 档设置壳内键盘快捷键表被壳裁掉后半截，且表体自己不滚。 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');

describe('R946：窄档设置内容自己滚', () => {
  const css = (): string => readFileSync(join(REPO, 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

  it('窄档纵排 + 内容 min-height:0，快捷键表体在自己的盒里滚', () => {
    const c = css();
    expect(c).toMatch(/@media \(max-width: 460px\) \{[\s\S]*?\.ide-settings-pane \.ide-settings-body \{ flex-direction: column; flex-wrap: nowrap; \}/);
    expect(c).toMatch(/@media \(max-width: 460px\) \{[\s\S]*?\.ide-settings-pane \.ide-settings-content \{ flex: 1 1 auto; min-height: 0; \}/);
    expect(c).toContain('.ide-kb-body { flex: 1; min-height: 0; overflow: auto;');
  });
});
