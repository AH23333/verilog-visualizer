import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

describe('R667ow：IO 面板宿主不再每次渲染重建', () => {
  it('输入/输出类型表提到模块级，组件内不再重声明', () => {
    expect(src).toContain("const SB_IN_TYPES = ['Input', 'Button', 'Clock', 'NumEntry', 'NumInput', 'Constant'];");
    expect(src).toContain("const SB_OUT_TYPES = ['Lamp', 'Display7', 'NumDisplay', 'Output', 'Led', 'SevenSegment'];");
    expect(src.match(/const SB_IN_TYPES =/g)).toHaveLength(1);
    expect(src.match(/const SB_OUT_TYPES =/g)).toHaveLength(1);
  });

  it('写输入走 ref 门面，useMemo 依赖留空也不打旧闭包', () => {
    expect(src).toContain('const sbWriteInputVecRef = useRef(sbWriteInputVec);');
    expect(src).toContain('sbWriteInputVecRef.current = sbWriteInputVec;');
    expect(src).toContain('setInput: (id: string, value: 0 | 1) => sbWriteInputVecRef.current(id, String(value)),');
    expect(src).toContain('setInputVector: (id: string, vector: string) => sbWriteInputVecRef.current(id, vector),');
  });
});
