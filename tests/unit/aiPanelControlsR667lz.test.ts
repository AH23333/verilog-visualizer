import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lz：AI 面板开合补管辖域', () => {
  const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

  it('活动栏 AI 钮只在面板开着时指向面板，面板根有对应 id', () => {
    expect(read('src/app/IdeShell.tsx')).toContain("aria-controls={auxOpen ? 'vv-ai-panel' : undefined}");
    expect(read('src/app/AIPanel.tsx')).toContain('id="vv-ai-panel"');
  });
});
