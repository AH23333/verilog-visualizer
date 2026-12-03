import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/FsmTableModal.tsx'), 'utf8');

describe('R667gm：状态机四个元数据输入框具名', () => {
  it('data-fsm-meta 键保留，aria-label 走中文名', () => {
    const s = src();
    expect(s).toContain('<input data-fsm-meta={key} aria-label={aria}');
    expect(s).toContain("input('states', t('状态数')");
    expect(s).toContain("input('init', t('初始')");
    expect(s).toContain("input('in', t('输入位')");
    expect(s).toContain("input('out', t('输出位')");
  });
});
