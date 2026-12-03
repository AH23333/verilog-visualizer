import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lh：跨文件改名确认开窗接焦、关窗还位', () => {
  const src = () => readFileSync(resolve(process.cwd(), 'src/app/RenameReview.tsx'), 'utf8');

  it('面板可编程聚焦，开/关成对还焦', () => {
    const s = src();
    expect(s).toContain('const rootRef = useRef<HTMLDivElement>(null);');
    expect(s).toContain('rootRef.current?.focus();');
    expect(s).toContain('return () => { prev?.focus?.(); };');
    expect(s).toContain('ref={rootRef} tabIndex={-1}');
  });
});
