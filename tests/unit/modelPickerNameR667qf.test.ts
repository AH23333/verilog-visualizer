import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667qf 模型按钮名与可见字一致', () => {
  it('可见字不再先截成省略号，折字交给 CSS', () => {
    const c = read('src/app/AgentComposerControls.tsx');
    expect(c).not.toContain('shortForWidth(tail, 12)');
    expect(c).not.toContain("import { shortForWidth } from './displayFace'");
    expect(c).toContain('textOverflow: \'ellipsis\'');
    expect(c).toContain('{modelFace(modelLabel)}');
  });

  it('可访问名仍带完整模型名（title / aria 同源）', () => {
    const c = read('src/app/AgentComposerControls.tsx');
    expect(c).toContain('aria-label={`${t(\'当前模型\')} · ${modelLabel}`}');
    expect(c).toContain("title={modelsError || (canSwitchModel ? t('当前模型：{model}', { model: modelLabel }) : t('演示模式没有模型切换'))}");
  });
});
