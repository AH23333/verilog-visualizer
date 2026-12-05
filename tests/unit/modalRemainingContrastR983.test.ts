import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R983：剩余四颗弹窗对比度收口', () => {
  it('DFF 应用钮走按钮令牌，禁用行不再用整体透明度压暗说明文字', () => {
    const dff = read('src/components/DffPortsModal.tsx');
    expect(dff).toContain("background: 'var(--button-bg)', color: 'var(--button-fg)'");
    expect(dff).not.toContain('opacity: on[c.key] ? 1 : 0.75');
    expect(dff).not.toContain('opacity: bothEnSrst ? 1 : 0.5');
    expect(dff).toContain("color: 'var(--text-secondary)'");
  });

  it('改绑弹窗路径/绑定/空态文字改用次级文字色', () => {
    const rebind = read('src/components/RebindDialog.tsx');
    expect(rebind).toContain("fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)'");
    expect(rebind).toContain("textAlign: 'center', color: 'var(--text-secondary)'");
    expect(rebind).not.toContain("fontSize: 'var(--fs-sm)', color: 'var(--text-muted)'");
  });

  it('文件绑定确认钮与表达式生成主钮走按钮令牌', () => {
    expect(read('src/components/SandboxFileBindingDialog.tsx')).toContain("background: 'var(--button-bg)'");
    expect(read('src/components/ExprGenDialog.tsx')).toContain("background: ok && gateNameOk ? 'var(--button-bg)'");
  });
});
