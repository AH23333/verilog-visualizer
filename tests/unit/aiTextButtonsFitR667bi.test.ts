import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667bi 文字动作钮不再继承 24px 图标宽', () => {
  it('消息编辑与线程重命名的四颗文字钮都 width:auto + minWidth:60', () => {
    const s = read('src/app/AIPanel.tsx');
    const attrs = [
      'data-workbench-ai-message-edit-cancel',
      'data-workbench-ai-message-edit-save',
      'data-workbench-ai-thread-rename-cancel',
      'data-workbench-ai-thread-rename-save',
    ];
    for (const attr of attrs) {
      const i = s.indexOf(attr);
      const block = s.slice(i, s.indexOf('</button>', i));
      expect(block, attr).toContain("width: 'auto'");
      expect(block, attr).toContain('minWidth: 60');
    }
  });
});
