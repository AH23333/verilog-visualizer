import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667bd AI 配置说人话', () => {
  it('供应商标签不再夹英文协议名', () => {
    const s = read('src/app/agentProviders.ts');
    expect(s).not.toContain('OpenAI compatible');
    expect(s).toContain("label: 'Gemini（OpenAI 兼容）'");
    expect(s).toContain("label: '自定义（OpenAI 兼容）'");
  });

  it('模型与密钥占位不再教开发语法/长句', () => {
    const s = read('src/app/AgentConnectionConfig.tsx');
    expect(s).toContain("t('模型名（留空＝默认）')");
    expect(s).toContain("t('已设 · 留空不改')");
    expect(s).not.toContain('provider/model（留空＝默认）');
    expect(s).not.toContain('留空提交＝不动');
    const en = read('src/i18n/en.ts');
    expect(en).toContain("'已设 · 留空不改': 'Set · leave blank to keep'");
    expect(en).toContain('"模型名（留空＝默认）": "Model name (blank = default)"');
  });
});
