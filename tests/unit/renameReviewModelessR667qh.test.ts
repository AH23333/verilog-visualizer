import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667qh 跨文件改名确认是 modeless dialog', () => {
  it('显式 aria-modal=false（不是模态，别把编辑器锁给读屏）', () => {
    const c = read('src/app/RenameReview.tsx');
    expect(c).toContain('data-workbench-rename-review role="dialog" aria-modal="false"');
    expect(c).not.toContain('data-workbench-rename-review role="dialog" aria-modal="true"');
  });

  it('仍是右侧 modeless 卡（无遮罩、不锁焦点）', () => {
    const c = read('src/app/RenameReview.tsx');
    expect(c).toContain("position: 'absolute', right: 16, top: 48");
    expect(c).not.toContain('data-workbench-rename-overlay');
  });
});
