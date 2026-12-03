import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/AgentComposerControls.tsx'), 'utf8');

describe('R667la：权限确认层 Tab 自囚、Esc 只退一层', () => {
  it('Tab 在取消/确定两钮间成环', () => {
    const s = src();
    expect(s).toContain('document.activeElement === cancelRef.current ? acceptRef.current : cancelRef.current');
    expect(s).toContain('document.activeElement === acceptRef.current ? cancelRef.current : acceptRef.current');
  });

  it('Esc 在确认层退层并把焦点还给清单，外层捕获相让路', () => {
    const s = src();
    expect(s).toContain("closest?.('[data-workbench-ai-permission-confirm]')");
    expect(s).toContain('confirmation.cancel();');
    expect(s).toContain('requestAnimationFrame(() => listRef.current?.focus());');
    expect(s).toContain("if (e.key === 'Tab') {");
    expect(s).toContain('acceptRef.current');
  });
});
