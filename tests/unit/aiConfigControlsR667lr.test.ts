import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lr：AI 面板 API 配置开合补管辖域', () => {
  const src = () => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('配置钮按后端指向各自分支，两分支不再共用 id', () => {
    const s = src();
    expect(s).toContain("aria-controls={configOpen && agent ? (agent.backend === 'aider' ? 'vv-ai-config-aider' : 'vv-ai-config-native') : undefined}");
    expect(s).toContain('id="vv-ai-config-native"');
    expect(s).toContain('id="vv-ai-config-aider"');
    expect((s.match(/id="vv-ai-config"/g) ?? []).length).toBe(0);
  });
});
