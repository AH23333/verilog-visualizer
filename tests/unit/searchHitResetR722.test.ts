import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R722：搜索结果换代清空命中光标', () => {
  const read = (): string => readFileSync(resolve(process.cwd(), 'src/app/SearchView.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('receipt 换代即回 -1，不再让旧序号指向新命中', () => {
    expect(read()).toContain('useEffect(() => { setHitCursor(-1); }, [session.receipt]);');
  });

  it('折叠只按界内夹，不额外清光标', () => {
    const s = read();
    expect(s).toContain('const hitCur = hitCursor >= 0 && hitCursor < visibleHits.length ? hitCursor : -1;');
    expect(s).not.toContain('setHitCursor(-1); }, [session.collapsed]');
  });
});
