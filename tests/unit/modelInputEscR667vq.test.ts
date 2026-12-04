import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string): string => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667vq：AI 模型名输入 Esc 撤销草稿', () => {
  it('AIPanel：Esc 回 status 真值且不冒泡，Enter 路径保留', () => {
    const s = read('src/app/AIPanel.tsx');
    expect(s).toContain("if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setModelDraft(agent?.model ?? ''); setModelErr(''); return; }");
    expect(s).toContain("if (e.key === 'Enter' && !imeComposing(e.nativeEvent))");
  });

  it('ChatPanel：Esc 回 agent.model，不触发失焦提交', () => {
    const s = read('src/canvas/ChatPanel.tsx');
    expect(s).toContain("if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setModelDraft(agent.model ?? ''); return; }");
  });
});
