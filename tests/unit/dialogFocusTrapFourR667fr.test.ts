import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const files = [
  'src/components/BusWidthDialog.tsx',
  'src/components/RebindDialog.tsx',
  'src/components/SnapshotDialog.tsx',
  'src/components/SandboxFileBindingDialog.tsx',
];

describe('R667fr：四颗对话框也吃 Tab 焦点环', () => {
  for (const file of files) {
    it(`${file} 用 useDialogFocus 取代手写建焦`, () => {
      const s = readFileSync(resolve(process.cwd(), file), 'utf8');
      expect(s).toContain("import { useDialogFocus } from '../lib/useDialogFocus';");
      expect(s).toContain('const panelRef = useDialogFocus<HTMLDivElement>();');
      expect(s).not.toContain('panelRef.current?.focus()');
    });
  }
});
