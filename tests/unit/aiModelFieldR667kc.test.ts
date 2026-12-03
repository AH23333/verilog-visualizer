import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

describe('R667kc：AI 模型输入具名与错误播报', () => {
  it('Aider 模型输入有可读名', () => {
    expect(src()).toContain("aria-label={t('Aider 模型名或本地服务地址')}");
  });
  it('模型不可达错误为 alert', () => {
    expect(src()).toContain('data-workbench-ai-model-error role="alert"');
  });
});
