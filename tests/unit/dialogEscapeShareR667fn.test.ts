import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const files = [
  'src/components/BusWidthDialog.tsx',
  'src/components/RebindDialog.tsx',
  'src/components/SnapshotDialog.tsx',
  'src/components/SandboxFileBindingDialog.tsx',
];

describe('R667fn：四颗对话框复用 Escape/焦点还位钩子', () => {
  for (const file of files) {
    it(`${file} 不再自写 closeRef 监听`, () => {
      const s = readFileSync(resolve(process.cwd(), file), 'utf8');
      expect(s).toContain("import { useEscapeClose } from '../lib/useEscapeClose';");
      expect(s).toMatch(/useEscapeClose\(on(Close|Cancel)\);/);
      expect(s).not.toContain('addEventListener(\'keydown\'');
      expect(s).not.toContain('closeRef.current');
    });
  }
});
