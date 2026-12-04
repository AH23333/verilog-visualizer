import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const canvas = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/CanvasApp.tsx'), 'utf8');
const modal = (): string =>
  readFileSync(resolve(process.cwd(), 'src/components/SandboxExpandModal.tsx'), 'utf8');

describe('R667vi：子电路预览的 Esc 只留一颗主人', () => {
  it('CanvasApp 不再旁挂第二颗无台账 Esc 监听', () => {
    const s = canvas();
    const at = s.indexOf('const [previewSub');
    expect(at).toBeGreaterThan(0);
    expect(s.slice(at, at + 420)).not.toContain("window.addEventListener('keydown'");
  });

  it('预览弹窗自己走 useEscapeClose（已进台账）', () => {
    expect(modal()).toContain('useEscapeClose(onClose);');
  });
});
