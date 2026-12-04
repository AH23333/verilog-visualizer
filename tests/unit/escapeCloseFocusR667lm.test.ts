import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lm：对话框还位目标用稳定初值', () => {
  const src = () => readFileSync(resolve(process.cwd(), 'src/lib/useEscapeClose.ts'), 'utf8');

  it('还位目标不再从 ref.current 读，cleanup 用同一颗', () => {
    const s = src();
    expect(s).toContain('const [prevFocus] = useState<HTMLElement | null>(');
    expect(s).toContain('if (prevFocus?.isConnected) prevFocus.focus();');
    expect(s).not.toContain('prevFocus.current');
  });
});
