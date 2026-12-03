import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxToolbar.tsx'), 'utf8');

describe('R667kr：沙盒工具栏图标全隐藏', () => {
  it('本文件所有 lucide 图标都带 aria-hidden', () => {
    const s = src();
    const imported = s.match(/import\s*\{([^}]+)\}\s*from\s*['"]lucide-react['"]/)![1]
      .split(',').map((x) => x.trim()).filter(Boolean);
    for (const icon of imported) {
      const tags = s.match(new RegExp(`<${icon}\\b[\\s\\S]*?/>`, 'g')) ?? [];
      for (const tag of tags) expect(tag, `${icon} 缺 aria-hidden`).toContain('aria-hidden');
    }
  });
});
