import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

describe('R667kc：AI 模型输入具名与错误播报', () => {
  it('Aider 模型输入有可读名', () => {
    expect(src()).toContain("aria-label={t('Aider 模型名或本地服务地址')}");
  });
  it('模型不可达错误为 alert（外层锚＋内层文本 alert）', () => {
    // R667st：role=alert 后来从容器下移到文本 span——容器重渲染时不会整块反复播报，
    // 仍保证新增错误句被读屏即时念出。两件套一起钉。
    expect(src()).toContain('data-workbench-ai-model-error');
    expect(src()).toContain('<span role="alert"');
    expect(src()).toContain("t('模型不可达：{msg}', { msg: modelErr })");
  });
});
