import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667am（c61）：后端名只念一次，且不再带开发口径括注。
 * 旧形状态行文本「opencode（Agent 主运行时）」＋下拉同一串；
 * 主运行时的事实仍在 shared/agentBackends.json 的 why 里，不上标签。
 */
describe('R667am AI 后端名去重去行话', () => {
  it('名册与扩展壳镜像只留 opencode', () => {
    const table = JSON.parse(read('shared/agentBackends.json')) as { backends: { id: string; label: string }[] };
    expect(table.backends.find((b) => b.id === 'opencode')?.label).toBe('opencode');
    expect(read('extension/package.nls.zh-cn.json')).toContain('"vv.config.verilogViz.agent.backend.label3": "opencode"');
    expect(read('extension/package.nls.json')).toContain('"vv.config.verilogViz.agent.backend.label3": "opencode"');
  });

  it('面板状态行不再渲染后端文本', () => {
    const panel = read('src/app/AIPanel.tsx');
    expect(panel).not.toContain('speaker');
    expect(panel).toContain('{statusNote && (');
  });

  it('旧 Rust 名册的长 label 在上屏前收短', () => {
    const panel = read('src/app/AIPanel.tsx');
    expect(panel).toContain("const backendLabel = (id: string, label: string) => id === 'opencode' ? 'opencode' : id === 'mock' ? t('罐头演示（mock）') : label;");
    expect(panel).toContain('{backendLabel(r.id, r.label)}');
  });
});
