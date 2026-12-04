import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667vy：消息编辑 Esc 不连坐关闭 AI 面板', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('编辑框 Esc 在 preventDefault 后 stopPropagation，面板级 Esc 收不到', () => {
    const at = src.indexOf('data-workbench-ai-message-edit-editor');
    const block = src.slice(at, at + 1600);
    expect(block).toContain("if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelEdit(); return; }");
    expect(block).not.toContain("if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); return; }");
  });
});
