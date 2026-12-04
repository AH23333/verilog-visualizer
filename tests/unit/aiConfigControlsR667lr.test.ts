import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lr：AI 面板 API 配置开合补管辖域', () => {
  const src = () => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('配置钮开时指向配置区，两条后端分支共用一个 id', () => {
    const s = src();
    expect(s).toContain("aria-controls={configOpen ? 'vv-ai-config' : undefined}");
    expect((s.match(/id="vv-ai-config"/g) ?? []).length).toBe(2);
  });
});
