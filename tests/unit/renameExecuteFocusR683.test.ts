import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R683：跨文件改名执行后焦点不落 body', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/RenameReview.tsx'), 'utf8');

  it('执行钮忙碌/零勾时用 aria-disabled，不用原生 disabled', () => {
    expect(source).toContain('aria-disabled={busy || checkedN === 0 || undefined}');
    expect(source).not.toContain('disabled={busy || checkedN === 0}');
  });

  it('忙碌时点击短路，执行中焦点留在原钮', () => {
    expect(source).toContain('if (!busy && checkedN > 0) void executeCheckedRename();');
    expect(source).toContain('aria-busy={busy}');
  });

  it('执行完把焦点交给「关闭」', () => {
    expect(source).toContain('const doneCloseRef = useRef<HTMLButtonElement>(null);');
    expect(source).toContain("if (s.phase !== 'done') return;");
    expect(source).toContain('requestAnimationFrame(() => doneCloseRef.current?.focus())');
    expect(source).toContain('ref={doneCloseRef}');
  });
});
