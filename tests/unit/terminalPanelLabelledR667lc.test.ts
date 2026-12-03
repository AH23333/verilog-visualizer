import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lc：终端面板按活动会话报名字', () => {
  it('每颗会话 tab 有稳定 id，tabpanel 用活动 tab 的 id 作 aria-labelledby', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8');
    expect(s).toContain('id={`vv-term-tab-${m.id}`}');
    expect(s).toContain('aria-labelledby={activeId ? `vv-term-tab-${activeId}` : undefined}');
    expect(s).toContain("aria-label={activeId ? undefined : t('终端')}");
  });
});
