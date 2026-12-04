import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string =>
  readFileSync(resolve(process.cwd(), 'src/app/KeybindingsView.tsx'), 'utf8');

describe('R667vj：改绑捕获态点击别处即退', () => {
  it('捕获钮带认领标记，指针落在别处退出捕获', () => {
    const s = src();
    expect(s).toContain("data-kb-capturing={captureFor === r.id ? '' : undefined}");
    expect(s).toContain("if (t?.closest?.('[data-kb-capturing]')) return;");
    expect(s).toContain('setCaptureFor(null);');
  });

  it('监听在 pointerdown 捕获相挂/摘，退捕获后不再吃键', () => {
    const s = src();
    expect(s).toContain("document.addEventListener('pointerdown', onDown, true);");
    expect(s).toContain("document.removeEventListener('pointerdown', onDown, true);");
    expect(s).toContain('}, [captureFor]);');
  });
});
