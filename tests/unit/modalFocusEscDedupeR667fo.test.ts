import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const files = [
  'src/components/DffPortsModal.tsx',
  'src/components/FsmTableModal.tsx',
  'src/components/MemPortsModal.tsx',
  'src/components/MemoryViewModal.tsx',
  'src/components/SandboxExpandModal.tsx',
];

const read = (file: string) => readFileSync(resolve(process.cwd(), file), 'utf8');

describe('R667fo：五颗模态框初始焦点与 Esc 单挂', () => {
  for (const file of files) {
    it(`${file} 面板可聚焦且不手挂第二份 Esc`, () => {
      const s = read(file);
      expect(s).toContain("import { useDialogFocus } from '../lib/useDialogFocus';");
      expect(s).toContain('const panelRef = useDialogFocus<HTMLDivElement>();');
      expect(s).toContain('ref={panelRef} tabIndex={-1}');
      expect(s).not.toContain("addEventListener('keydown'");
    });
  }

  it('存储器编辑框的 Esc 不再冒到 window 关整框', () => {
    const s = read('src/components/MemoryViewModal.tsx');
    expect(s).toContain("if (e.key === 'Escape') { e.stopPropagation(); setEditing(null); setDraft(''); }");
  });
});
