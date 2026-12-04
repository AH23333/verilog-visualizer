import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R721：危险确认默认焦点落在取消', () => {
  const read = (): string => readFileSync(resolve(process.cwd(), 'src/app/quickInput/QuickInputLayer.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('danger 时 focus 取消钮，普通确认仍 focus 确定钮', () => {
    const s = read();
    expect(s).toContain('const cancelRef = useRef<HTMLButtonElement>(null);');
    expect(s).toContain('(o.danger ? cancelRef.current : okRef.current)?.focus()');
    expect(s).toContain('}, [o.danger]);');
  });

  it('取消钮挂 cancelRef，确认钮仍挂 okRef', () => {
    const s = read();
    expect(s).toContain('data-vv-cancel="" ref={cancelRef}');
    expect(s).toContain('data-vv-ok="" ref={okRef}');
  });
});
