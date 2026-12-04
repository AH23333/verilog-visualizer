import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R718：会话更多钮的 expanded/controls 同域', () => {
  const at = src.indexOf('data-workbench-ai-thread-more=');
  const block = src.slice(at, src.indexOf('data-workbench-ai-thread-new=', at));

  it('搜索/改名弹层打开时，更多钮不再自称展开', () => {
    expect(block).toContain("aria-expanded={panel === 'menu' || mutationPanel !== null}");
    expect(block).toContain("aria-controls={panel === 'menu' || mutationPanel !== null ? 'vv-ai-thread-popover' : undefined}");
  });

  it('不再按任意 panel 打开就挂 controls', () => {
    expect(block).not.toContain('panel !== null || mutationPanel !== null');
  });
});
