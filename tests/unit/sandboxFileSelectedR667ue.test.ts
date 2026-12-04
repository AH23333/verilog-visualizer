import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const tree = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8');

describe('R667ue：沙盒文件行的选中语义', () => {
  it('不再把「打开文件」按钮谎报成 toggle（aria-pressed）', () => {
    const s = tree();
    expect(s).not.toContain('aria-pressed={selected}');
    expect(s).toContain("selected ? t('打开文件「{name}」（已选中）', { name: f.name })");
  });

  it('当前文件仍由 aria-current 表达，选中态进可访问名', () => {
    const s = tree();
    expect(s).toContain("aria-current={isActive ? 'true' : undefined}");
    expect(readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8')).toContain("'打开文件「{name}」（已选中）': 'Open file \"{name}\" (selected)'");
  });
});
