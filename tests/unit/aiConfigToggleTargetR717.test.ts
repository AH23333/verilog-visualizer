import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R717：API 配置钮无目标时不假装展开', () => {
  it('aria-expanded 与渲染前提同源（configOpen 且 agent 在位）', () => {
    expect(src).toContain('aria-expanded={configOpen && !!agent}');
    expect(src).not.toContain('aria-expanded={configOpen}');
  });

  it('无 agent 时 aria-disabled 且点击不翻状态', () => {
    expect(src).toContain('aria-disabled={busy || !agent || undefined}');
    expect(src).toContain('if (!busy && agent) onConfigOpenChange(!configOpen);');
  });
});
