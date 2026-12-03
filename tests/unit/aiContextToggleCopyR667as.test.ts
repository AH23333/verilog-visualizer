import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667as AI 上下文开关人话化', () => {
  it('按钮只念「上下文」，标题说清带不带什么', () => {
    const panel = read('src/app/AIPanel.tsx');
    expect(panel).not.toContain("t('现场')");
    expect(panel).not.toContain("t('现场·关')");
    expect(panel).not.toContain('现场随行·开');
    expect(panel).toContain("{t('上下文')}");
    expect(panel).toContain('已带上工作上下文');
    expect(panel).toContain('不带工作上下文');
  });

  it('开/关有可见状态，不只靠标题和透明度', () => {
    const panel = read('src/app/AIPanel.tsx');
    expect(panel).toContain('codicon-check');
    expect(panel).toContain('codicon-circle-slash');
    expect(panel).toContain("color: on ? 'var(--ide-accent)'");
    expect(panel).toContain("border: `1px solid ${on ? 'var(--ide-accent)' : 'var(--ide-border-strong)'}`");
  });
});
