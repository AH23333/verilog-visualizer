import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667ap 设置助手后端名只念一次', () => {
  it('不再单起一行复述当前后端，当前项改行内标记', () => {
    const s = read('src/canvas/SettingsPanel.tsx');
    expect(s).not.toContain("t('现在答你的是')");
    expect(s).toContain("r.id === st.agent?.backend ?");
    expect(s).toContain("t('（当前）')");
  });

  it('opencode 上屏收短，旧名册长 label 不再出现', () => {
    const s = read('src/canvas/SettingsPanel.tsx');
    expect(s).toContain("r.id === 'opencode' ? 'opencode' : t(r.label)");
    expect(s).toContain('data-testid="set-agent-backends"');
  });
});
