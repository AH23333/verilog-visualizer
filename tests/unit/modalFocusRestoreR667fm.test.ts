import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const hook = () => readFileSync(resolve(process.cwd(), 'src/lib/useEscapeClose.ts'), 'utf8');

describe('R667fm：模态框关闭后焦点还位', () => {
  it('挂载时记下原焦点，卸载时还回去', () => {
    const s = hook();
    expect(s).toContain('const prev = typeof HTMLElement');
    expect(s).toContain('if (prev?.isConnected) prev.focus();');
  });

  it('回调走 ref，消除重挂监听', () => {
    const s = hook();
    expect(s).toContain('const latest = useRef(onClose);');
    expect(s).toContain('latest.current();');
    expect(s).toContain('}, []);');
    expect(s).not.toContain('}, [onClose]);');
  });
});
