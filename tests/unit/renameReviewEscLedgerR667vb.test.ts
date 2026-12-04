import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/app/RenameReview.tsx'), 'utf8');

describe('R667vb：跨文件改名确认清单的 Esc 进全场台账', () => {
  it('open/done 报到，关窗或转 executing 销账', () => {
    const s = src();
    expect(s).toContain('const escId = useId();');
    expect(s).toContain('claimEsc(escId);');
    expect(s).toContain('releaseEsc(escId);');
    expect(s).toContain('}, [s.phase, escId]);');
  });

  it('只在自己最顶时吞 Esc，后开的命令面板先拿走', () => {
    const s = src();
    const guard = s.indexOf('if (!escBelongsTo(escId)) return;');
    const prevent = s.indexOf('e.preventDefault();', s.indexOf('const onKey'));
    expect(guard).toBeGreaterThan(0);
    expect(prevent).toBeGreaterThan(guard);
  });
});
