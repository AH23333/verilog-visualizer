import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667vr：设置草稿输入 Esc 撤销而不是提交/关页', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8');

  it('两处草稿输入都先吃掉 Esc 并回 shown', () => {
    const hits = src.match(/if \(e\.key === 'Escape'\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); setDraft\(shown\); return; \}/g) ?? [];
    expect(hits.length).toBe(2);
    expect(src).toContain('onBlur={fire}');
  });
});
