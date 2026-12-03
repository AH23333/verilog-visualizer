import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667bg 会话操作菜单左对齐', () => {
  it('两个 menuitem 都显式 flex-start，不再居中', () => {
    const s = read('src/app/AIPanel.tsx');
    const menu = s.slice(s.indexOf('data-workbench-ai-thread-menu'), s.indexOf('data-workbench-ai-thread-mutation-panel'));
    expect(menu.match(/justifyContent: 'flex-start'/g)?.length).toBe(2);
    expect(menu).not.toContain("justifyContent: 'center'");
  });
});
