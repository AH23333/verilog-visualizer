import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');

describe('R667os：挂载型 effect 从 ref 取当下主人', () => {
  it('reload / applyRootSwap 各有一枚渲染期 ref', () => {
    expect(src).toContain('const reloadRef = useRef(reload);');
    expect(src).toContain('reloadRef.current = reload;');
    expect(src).toContain('const applyRootSwapRef = useRef(applyRootSwap);');
    expect(src).toContain('applyRootSwapRef.current = applyRootSwap;');
  });

  it('轮询 effect 与 fsChanged effect 先取 ref 再闭包', () => {
    const pollAt = src.indexOf('const poll = setInterval');
    expect(src.slice(src.lastIndexOf('useEffect', pollAt), pollAt)).toContain('const reload = reloadRef.current;');
    const fsAt = src.indexOf('const onFsChanged =');
    const fsHead = src.slice(src.lastIndexOf('useEffect', fsAt), fsAt);
    expect(fsHead).toContain('const reload = reloadRef.current;');
    expect(fsHead).toContain('const applyRootSwap = applyRootSwapRef.current;');
  });
});
