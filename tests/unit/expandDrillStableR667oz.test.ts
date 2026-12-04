import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxExpandModal.tsx'), 'utf8');

describe('R667oz：钻取回调按栈顶/作用域换身份，渲染 effect 写实依赖', () => {
  it('drillInto 是 useCallback，依赖 scope 与 top', () => {
    expect(src).toContain('const drillInto = useCallback((subCell: any) => {');
    expect(src).toContain('}, [scope, top]);');
  });

  it('渲染 effect 依赖含 top 与 drillInto', () => {
    expect(src).toContain('}, [stack, top, theme, autoLayout, scope, drillInto]);');
  });
});
