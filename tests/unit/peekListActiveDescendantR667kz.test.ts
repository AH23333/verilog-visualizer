import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/PeekOverlay.tsx'), 'utf8');

describe('R667kz：Peek 列表持焦并播报选中项', () => {
  it('listbox 可聚焦且用 aria-activedescendant 指向当前 option', () => {
    const s = src();
    expect(s).toContain('ref={listRef} role="listbox" tabIndex={0}');
    expect(s).toContain('aria-activedescendant={s.selected >= 0 ? `${listId}-opt-${s.selected}` : undefined}');
    expect(s).toContain('id={`${listId}-opt-${i}`}');
  });

  it('开层抢焦、关层还位', () => {
    const s = src();
    expect(s).toContain('previousFocus.current = document.activeElement instanceof HTMLElement');
    expect(s).toContain('listRef.current?.focus();');
    expect(s).toContain('if (prev?.isConnected) prev.focus();');
  });
});
