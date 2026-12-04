import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R673：权限确认层退场，焦点回菜单', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AgentComposerControls.tsx'), 'utf8');
  const at = source.indexOf('function OptionMenu');
  const block = source.slice(at, source.indexOf('function', at + 20));

  it('确认层开＝焦点进取消钮，确认层退＝焦点回 listbox', () => {
    expect(block).toContain('if (hasConfirmation) cancelRef.current?.focus();');
    expect(block).toContain('else listRef.current?.focus();');
  });

  it('同一个 effect 跟 hasConfirmation 走，取消后不再留在已卸载的按钮上', () => {
    expect(block).toContain('}, [hasConfirmation]);');
    expect(block).not.toContain('useEffect(() => { listRef.current?.focus(); }, []);');
  });
});
