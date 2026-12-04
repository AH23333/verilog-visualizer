import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const src = readFileSync(join(root, 'src/app/CheckpointDock.tsx'), 'utf8');

describe('R667z 收起检查点册子后焦点回到触发器', () => {
  it('收起＝关册子＋下一帧把焦点交回「回滚」钮', () => {
    expect(src).toContain('const triggerRef = useRef<HTMLButtonElement | null>(null);');
    expect(src).toContain('setOpen(false);');
    expect(src).toContain('requestAnimationFrame(() => triggerRef.current?.focus());');
  });

  it('触发器与册子的 onClose 都接到同一条动线', () => {
    expect(src).toContain('ref={triggerRef}');
    expect(src).toContain('onClose={closeDialog}');
    expect(src).not.toContain('onClose={() => setOpen(false)}');
  });
});
