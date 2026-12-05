/**
 * R1008：快捷键页两个「恢复默认」动作都把焦点还回去——全清钮点完即卸载，
 * 单行恢复钮点完也卸载；若不管焦点，键盘用户会掉到 BODY，下一次 Tab 从页面开头重来。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const view = readFileSync(join(__dirname, '..', '..', 'src/app/KeybindingsView.tsx'), 'utf8')
  .replace(/\r\n/g, '\n');

describe('R1008：恢复默认后的焦点落点', () => {
  it('全清回搜索框、单行回本行改绑铅笔', () => {
    expect(view).toContain('const searchRef = useRef<HTMLInputElement>(null);');
    expect(view).toContain('ref={searchRef}');
    expect(view).toContain('searchRef.current?.focus();');
    expect(view).toContain("querySelector<HTMLButtonElement>('[data-workbench-keybindings-edit]')");
    expect(view).toContain('editBtn?.focus();');
  });
});
