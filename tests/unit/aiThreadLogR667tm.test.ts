import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

describe('R667tm：AI 对话流活区语义', () => {
  it('视口挂 role=log + polite + additions text + 可访问名', () => {
    const s = src();
    expect(s).toContain('function AiThreadViewport(');
    expect(s).toContain('role="log" aria-live="polite" aria-relevant="additions text"');
    expect(s).toContain("aria-label={t('对话记录')}");
  });

  it('流式期间 aria-busy 压播报，结束后才整段读', () => {
    const s = src();
    expect(s).toContain('const running = useAuiState((s) => s.thread.isRunning)');
    expect(s).toContain('aria-busy={running || undefined}');
  });

  it('⛔ 退回无 role 的裸 ThreadPrimitive.Viewport', () => {
    const s = src();
    const bare = s.match(/<ThreadPrimitive\.Viewport(?![^>]*role="log")/g) ?? [];
    expect(bare).toHaveLength(0);
    expect(s).toContain('<AiThreadViewport>');
    expect(s).toContain('</AiThreadViewport>');
  });
});
