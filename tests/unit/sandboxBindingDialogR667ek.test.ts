import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxFileBindingDialog.tsx'), 'utf8');

describe('R667ek：沙盒文件绑定弹窗补 Escape 出路与表单可读名', () => {
  it('Esc 与点遮罩同一条取消路（ref 固定回调，依赖表 []）', () => {
    const s = src();
    expect(s, '关窗回调塞 ref').toContain('const closeRef = useRef(onCancel);');
    expect(s, 'Esc 走取消而不是静默').toContain("if (e.key === 'Escape') closeRef.current();");
    expect(s, '卸载摘监听').toContain("document.removeEventListener('keydown', onKey);");
  });

  it('面板是具名 modal dialog，每颗下拉有自己的可读名', () => {
    const s = src();
    expect(s, 'dialog 角色').toContain('role="dialog"');
    expect(s, 'aria-modal').toContain('aria-modal="true"');
    expect(s, '按文件名报名').toContain("aria-label={t('部件绑定：{name}', { name: fileName })}");
    expect(s, '下拉按绑定名报名').toContain("aria-label={t('为 {name} 选择部件文件', { name: ct.name })}");
  });
});
