import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ml：画布聊天区域与忙碌态', () => {
  it('浮层是具名 region，生成中报 aria-busy', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8');
    expect(s).toContain('role="region"');
    expect(s).toContain("aria-label={t('AI 助手')}");
    expect(s).toContain('aria-busy={busy}');
  });
});
