import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R736：沙盒文件树改名铅笔与输入框回到 24px', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('改名铅笔不再只有 12px 图标加 2px 横内边距', () => {
    const s = src();
    expect(s).not.toContain("padding: '0 2px'");
    expect(s).toContain('width: 24, height: 24, justifyContent: \'center\'');
  });

  it('文件/文件夹改名输入框也不再只有一行字高', () => {
    expect(src()).toContain("height: 24, boxSizing: 'border-box', padding: '1px 4px'");
  });
});
