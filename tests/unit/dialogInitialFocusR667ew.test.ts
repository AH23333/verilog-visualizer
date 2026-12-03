import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667ew：四颗弹窗打开即把焦点交给面板', () => {
  const files = [
    'src/components/BusWidthDialog.tsx',
    'src/components/RebindDialog.tsx',
    'src/components/SnapshotDialog.tsx',
    'src/components/SandboxFileBindingDialog.tsx',
  ];

  it.each(files)('%s 有 panelRef + 挂载聚焦 + tabIndex=-1', (p) => {
    const s = read(p);
    expect(s, '面板 ref').toContain('const panelRef = useRef<HTMLDivElement>(null);');
    expect(s, '挂载即聚焦').toContain('useEffect(() => { panelRef.current?.focus(); }, []);');
    expect(s, '可编程聚焦').toContain('tabIndex={-1}');
    expect(s, 'ref 接到面板').toContain('ref={panelRef}');
  });
});
