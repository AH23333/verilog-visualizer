import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667jp：画布聊天与问题面板末三颗图标隐藏', () => {
  it('ChatPanel API 配置图标、BottomPanel 分组/行级别图标均 aria-hidden', () => {
    expect(read('src/canvas/ChatPanel.tsx')).toContain('codicon-settings" style={{ fontSize: 11, marginRight: 3 }} aria-hidden="true"');
    expect(read('src/app/BottomPanel.tsx')).toContain("codicon-warning')} aria-hidden=\"true\" />");
    expect(read('src/app/BottomPanel.tsx')).toContain("'codicon-error' : 'codicon-warning')} aria-hidden=\"true\" />");
  });
});
