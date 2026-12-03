import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { shortForWidth } from '../../src/app/displayFace';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667at AI 模型按钮短脸', () => {
  it('按显示宽折字', () => {
    expect(shortForWidth('vv-custom/bailu-agent', 12)).toBe('vv-custom/ba…');
    expect(shortForWidth('bailu', 12)).toBe('bailu');
  });

  it('模型按钮只念末段并折字，管理钮说全', () => {
    const c = read('src/app/AgentComposerControls.tsx');
    expect(c).toContain("label.slice(label.lastIndexOf('/') + 1)");
    expect(c).toContain('{modelFace(modelLabel)}');
    expect(c).toContain("{t('模型管理')}");
    expect(c).not.toContain("{t('管理')}");
  });
});
