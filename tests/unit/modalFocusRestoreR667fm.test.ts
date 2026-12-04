import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const hook = () => readFileSync(resolve(process.cwd(), 'src/lib/useEscapeClose.ts'), 'utf8');

describe('R667fm：模态框关闭后焦点还位', () => {
  it('渲染期记下原焦点，卸载时还回去', () => {
    const s = hook();
    // R667sx：useRef 改 useState 惰性初值——仍在渲染期只读一次，但拿到的是「本次挂载」的稳定值，
    // cleanup 闭包不会读到被后续渲染改写的 ref；effect 顺序同样影响不到它。
    expect(s).toContain('const [prevFocus] = useState<HTMLElement | null>(');
    expect(s).toContain('if (prevFocus?.isConnected) prevFocus.focus();');
    expect(s, '又退回 effect 里记焦点＝会被同帧 useDialogFocus 抢成面板').not.toContain('const prev = typeof HTMLElement');
  });

  it('回调走 ref，消除重挂监听', () => {
    const s = hook();
    expect(s).toContain('const latest = useRef(onClose);');
    expect(s).toContain('latest.current();');
    // prevFocus 是惰性初值且永不 set，escId 由 useId 稳定——仍是「一次挂载、一次摘除」。
    expect(s).toContain('}, [prevFocus, escId]);');
    expect(s).not.toContain('}, [onClose]);');
  });
});
