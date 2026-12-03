import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/PartSearchDialog.tsx'), 'utf8');

describe('R667fp：部件搜索窗 Esc 收回共享钩子', () => {
  it('只挂一份 Escape，且关闭后焦点可还位', () => {
    const s = src();
    expect(s).toContain("import { useEscapeClose } from '../lib/useEscapeClose';");
    expect(s).toContain('useEscapeClose(onClose);');
    expect(s).not.toContain("document.addEventListener('keydown'");
    expect(s).not.toContain('closeRef.current');
  });

  it('打开仍聚焦搜索框', () => {
    expect(src()).toContain('inputRef.current?.focus()');
  });
});
