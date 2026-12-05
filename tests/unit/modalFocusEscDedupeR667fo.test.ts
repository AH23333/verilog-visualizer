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
    // R667tc：编辑框 Esc 补了 setErr('') 清错，并在最前加 IME 组合态守卫
    //（组合态 Esc 只取消候选，不退出编辑）；stopPropagation 仍必须第一动作之后立刻发生。
    // R667vo 收编辑改走 cancelEdit（吃 blur 草稿＋焦点还回本行「编辑」钮），旧字面钉未跟，R886 定向跑红后对齐现形。
    expect(s).toContain("if (imeComposing(e.nativeEvent)) return;");
    expect(s).toContain("if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelEdit(addr); }");
  });
});
