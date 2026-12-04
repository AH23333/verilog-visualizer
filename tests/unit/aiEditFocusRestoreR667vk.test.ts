import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

describe('R667vk：消息编辑取消后焦点还给编辑钮', () => {
  it('Esc 与取消钮共走 cancelEdit，且编辑钮有 ref', () => {
    const s = src();
    expect(s).toContain('const editButtonRef = useRef<HTMLButtonElement>(null);');
    expect(s).toContain('ref={editButtonRef}');
    expect(s).toContain("if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelEdit(); return; }");
    expect(s).toContain('data-workbench-ai-message-edit-cancel="" disabled={branch?.busy} onClick={cancelEdit}');
  });

  it('收起后等下一帧还焦，无 rAF 宿主退回微任务', () => {
    const s = src();
    const at = s.indexOf('const refocusEditButton = (): void => {');
    const block = s.slice(at, at + 430);
    expect(at).toBeGreaterThan(0);
    expect(block).toContain('editButtonRef.current?.focus()');
    expect(block).toContain("typeof requestAnimationFrame === 'function'");
    expect(block).toContain('queueMicrotask');
  });
});
