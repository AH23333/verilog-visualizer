import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667oa：停止未确认的告警只包正文，重试/恢复钮同级', () => {
  it('两处面板的 alert 都落在文本 span 上', () => {
    for (const file of ['src/app/AIPanel.tsx', 'src/canvas/ChatPanel.tsx']) {
      const src = readFileSync(resolve(process.cwd(), file), 'utf8');
      const i = src.indexOf('data-workbench-ai-stop-unconfirmed');
      expect(i, file).toBeGreaterThan(-1);
      const block = src.slice(i, i + 500);
      expect(block, file).toContain('<span role="alert"');
      expect(block, file).not.toContain('<div role="alert"');
      expect(block.indexOf('<button'), file).toBeGreaterThan(block.indexOf('<span role="alert"'));
    }
  });
});
