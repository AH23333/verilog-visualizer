import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8');

describe('R667uv：层次结构行不再假装自己是展开按钮', () => {
  it('定位动作与展开动作拆成两颗真按钮，无嵌套交互', () => {
    const s = src();
    expect(s).not.toContain('role="button"\n                          tabIndex={0}');
    expect(s).toContain("aria-label={open ? t('收起子电路「{name}」', { name }) : t('展开子电路「{name}」', { name })}");
    expect(s).toContain('aria-expanded={open}');
    expect(s).toContain("aria-label={t('定位「{name}」', { name })}");
  });

  it('展开状态只挂在折叠按钮上，行不再重复声明', () => {
    const s = src();
    expect(s).not.toContain('aria-expanded={isSub ? open : undefined}');
    expect(s).toContain('</button>');
  });
});