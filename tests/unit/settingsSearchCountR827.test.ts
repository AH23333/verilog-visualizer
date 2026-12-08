import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R827：设置搜索框与结果计数建立描述关系', () => {
  it('输入框在过滤态用 aria-describedby 指向同一颗计数/状态节点', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain("aria-describedby={!kbMode && (query.trim() !== '' || onlyModified || focus !== 'all') ? 'settings-search-count' : undefined}");
    expect(s).toContain('id="settings-search-count" role="status"');
  });
});
