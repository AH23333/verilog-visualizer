import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8');

describe('R667fv：层次结构刷新钮有可读名', () => {
  it('纯图标钮同时给 aria-label 与 title', () => {
    expect(src()).toContain("aria-label={t('刷新层次结构')} title={t('刷新层次结构')}");
  });
});
