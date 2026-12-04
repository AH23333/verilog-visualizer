import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R825：独立画布 AI 配置面板补地标与收起名', () => {
  it('容器是带名的 region，收起钮有明确动作名与 title', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain('id="vv-chat-ai-config" role="region" aria-label={t(\'API 配置\')}');
    expect(s).toContain('aria-label={t(\'收起 API 配置\')} title={t(\'收起 API 配置\')}');
  });
});
