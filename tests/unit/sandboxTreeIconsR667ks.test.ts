import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

for (const file of ['src/components/SandboxSidebar.tsx', 'src/components/SandboxFileTree.tsx']) {
  describe(`R667ks：${file} 图标全隐藏`, () => {
    it('本文件所有 lucide 图标都带 aria-hidden', () => {
      const s = readFileSync(resolve(process.cwd(), file), 'utf8');
      const imported = s.match(/import\s*\{([^}]+)\}\s*from\s*['"]lucide-react['"]/)![1]
        .split(',').map((x) => x.trim()).filter(Boolean);
      for (const icon of imported) {
        const tags = s.match(new RegExp(`<${icon}\\b[\\s\\S]*?/>`, 'g')) ?? [];
        for (const tag of tags) expect(tag, `${icon} 缺 aria-hidden`).toContain('aria-hidden');
      }
    });
  });
}
