import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

describe('R667kp：AI 面板两处错误播报', () => {
  it('本机缺后端与助手消息错误均为 alert', () => {
    const s = src();
    expect(s).toContain('data-workbench-ai-backend-unavailable role="alert"');
    expect(s).toContain('<div role="alert" style={{ color: \'var(--ide-error)\', fontSize: 12.5');
  });
});
