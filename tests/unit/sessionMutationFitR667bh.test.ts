import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667bh 删除会话确认按钮不再挤成图标宽', () => {
  it('取消/确认两颗都解除 messageActionStyle 的 24px 宽', () => {
    const s = read('src/app/AIPanel.tsx');
    const start = s.indexOf('data-workbench-ai-thread-mutation-cancel');
    const block = s.slice(start, s.indexOf('</button>', s.indexOf('data-workbench-ai-thread-mutation-confirm')));
    expect(block.match(/width: 'auto'/g)?.length).toBe(2);
    expect(block.match(/minWidth: 60/g)?.length).toBe(2);
  });
});
