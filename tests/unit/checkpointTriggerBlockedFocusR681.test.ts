import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R681：回滚触发器忙碌期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/CheckpointDock.tsx'), 'utf8');

  it('blocked 时用 aria-disabled，不挂原生 disabled', () => {
    expect(source).toContain('aria-disabled={blocked || undefined}');
    expect(source).toContain('opacity: blocked ? 0.45 : 1');
    expect(source).not.toContain('disabled={blocked}');
  });

  it('blocked 时 openDialog 短路，焦点留在触发器', () => {
    expect(source).toContain('if (blocked) return;');
    expect(source).toContain('}, [pull, blocked]);');
  });
});
