import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

describe('R667to：AI 配置开合钮的 aria-controls 只指向真会渲染的面板', () => {
  it('configOpen 且 agent 在位时才挂 controls 与 expanded', () => {
    const s = src();
    expect(s).toContain('aria-expanded={configOpen && !!agent}');
    expect(s).toContain("aria-controls={configOpen && agent ? (agent.backend === 'aider' ? 'vv-ai-config-aider' : 'vv-ai-config-native') : undefined}");
    expect(s).toContain('aria-disabled={busy || !agent || undefined}');
  });

  it('两块配置面板同样以 agent 为渲染前提（目标 id 与 controls 判据同源）', () => {
    const s = src();
    expect(s).toContain("{configOpen && agent && agent.backend !== 'aider' && (");
    expect(s).toContain("{configOpen && agent?.backend === 'aider' && (");
  });

  it('⛔ 退回只判 configOpen 的旧形（无 agent 时指向不存在的面板）', () => {
    const s = src();
    expect(s).not.toContain("aria-controls={configOpen ? (agent?.backend");
  });
});
