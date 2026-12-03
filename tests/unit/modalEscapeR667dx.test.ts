import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8');

/**
 * R667dx（c150）：五个模态框的 Escape 出路。
 * 旧形只能点遮罩或右上角 ×，键盘用户关不掉；统一走 useEscapeClose，window 监听卸载即摘。
 */
describe('R667dx 模态框 Escape 关闭', () => {
  const hook = read('src/lib/useEscapeClose.ts');
  it('共享钩子：只认 Escape，挂 window 并在卸载时摘掉', () => {
    expect(hook).toContain("if (e.key !== 'Escape') return;");
    expect(hook).toContain("window.addEventListener('keydown', onKey)");
    expect(hook).toContain("window.removeEventListener('keydown', onKey)");
  });

  const files = [
    'src/components/DffPortsModal.tsx',
    'src/components/FsmTableModal.tsx',
    'src/components/MemoryViewModal.tsx',
    'src/components/MemPortsModal.tsx',
    'src/components/SandboxExpandModal.tsx',
    'src/components/ExprGenDialog.tsx',
  ];
  for (const file of files) {
    it(`${file} 已接 Escape 钩子`, () => {
      const src = read(file);
      expect(src).toContain("import { useEscapeClose } from '../lib/useEscapeClose';");
      expect(src).toMatch(/useEscapeClose\(on(Close|Cancel)\);/);
    });
  }
  it('表达式窗输入框的 Escape 不冒到 window（避免 onCancel 双跑）', () => {
    expect(read('src/components/ExprGenDialog.tsx'))
      .toContain("else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); }");
  });
});

describe('R667dy 模态框对话框语义', () => {
  const files = [
    'src/components/DffPortsModal.tsx',
    'src/components/FsmTableModal.tsx',
    'src/components/MemoryViewModal.tsx',
    'src/components/MemPortsModal.tsx',
    'src/components/SandboxExpandModal.tsx',
  ];
  for (const file of files) {
    it(`${file} 有 dialog 语义与可读名`, () => {
      const src = read(file);
      expect(src).toContain('role="dialog"');
      expect(src).toContain('aria-modal="true"');
      expect(src).toMatch(/aria-label=\{t\('[^']+'\)\}/);
    });
  }
});
