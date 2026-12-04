import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ls：AI 会话弹层补管辖域', () => {
  const src = () => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('搜索/改名/更多三钮各指同一会话弹层；弹层有稳定 id', () => {
    const s = src();
    expect(s).toContain("aria-controls={panel === 'search' ? 'vv-ai-thread-popover' : undefined}");
    expect(s).toContain("aria-controls={panel === 'rename' ? 'vv-ai-thread-popover' : undefined}");
    expect(s).toContain("aria-controls={panel === 'menu' || mutationPanel !== null ? 'vv-ai-thread-popover' : undefined}");
    expect(s).toContain('aria-expanded={panel === \'menu\' || mutationPanel !== null}');
    expect(s).toContain('id="vv-ai-thread-popover"');
  });
});
