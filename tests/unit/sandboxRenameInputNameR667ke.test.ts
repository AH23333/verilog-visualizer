import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8');

describe('R667ke：沙盒文件树行内改名具名', () => {
  it('文件与文件夹改名输入都有「重命名」可读名', () => {
    const s = src();
    expect(s).toContain("aria-label={t('重命名「{name}」', { name: f.name })}");
    expect(s).toContain("aria-label={t('重命名「{name}」', { name: child.name })}");
  });
});
