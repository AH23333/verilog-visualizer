import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667kf：三弹窗把 dialog 角色落到焦点面板', () => {
  it('Dff 面板本身是具名 dialog，遮罩不再是 dialog', () => {
    const s = read('src/components/DffPortsModal.tsx');
    expect(s).toMatch(/data-dffports-modal="" onClick=\{onClose\}\s+style=/);
    expect(s).toContain('role="dialog" aria-modal="true" aria-label={t(\'寄存器端口配置\')}');
  });
  it('Mem 面板本身是具名 dialog', () => {
    const s = read('src/components/MemPortsModal.tsx');
    expect(s).toMatch(/data-memports-modal="" onClick=\{onClose\}\s+style=/);
    expect(s).toContain('role="dialog" aria-modal="true" aria-label={t(\'存储器端口配置\')}');
  });
  it('Fsm 面板本身是具名 dialog', () => {
    const s = read('src/components/FsmTableModal.tsx');
    expect(s).toMatch(/data-fsm-modal="" onClick=\{onClose\}\s+style=/);
    expect(s).toContain('role="dialog" aria-modal="true" aria-label={t(\'状态机转移表\')}');
  });
});
