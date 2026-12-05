import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const panel = () => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

describe('R957：AI 服务下拉的 title 带当前后端全名', () => {
  it('窄档选中项被截断时，悬停能读到完整后端名，再读动作提示', () => {
    const s = panel();
    expect(s).toContain("const currentBackendName = currentBackend ? backendLabel(currentBackend.id, currentBackend.label) : '';");
    expect(s).toContain("title={`${currentBackendName ? `${currentBackendName} — ` : ''}${busy");
    expect(s).toContain("? t('AI 服务：正在跑一轮，结束后再切换（当前轮照旧跑完）。')");
    expect(s).toContain(": t('切换 AI 服务（下一轮生效）。')");
    expect(s).not.toContain('title={busy');
  });
});
