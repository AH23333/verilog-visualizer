import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const panel = readFileSync(join(root, 'src/app/AIPanel.tsx'), 'utf8');

describe('R667cw 会话搜索结果：当前会话不再只靠底色', () => {
  const start = panel.indexOf('data-workbench-ai-thread-search-panel');
  const end = panel.indexOf('data-workbench-ai-thread-rename-panel');
  const block = panel.slice(start, end);

  it('当前会话带 aria-current，屏读能听出选中', () => {
    expect(block).toContain("aria-current={meta.id === list.activeId ? 'true' : undefined}");
  });

  it('当前会话有钩形图标（形状差异，⛔ 只靠底色）', () => {
    expect(block).toContain('codicon-check');
    expect(block).toContain('aria-hidden="true"');
  });
});
