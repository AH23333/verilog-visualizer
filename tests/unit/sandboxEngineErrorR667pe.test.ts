import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R667pe：沙盒渲染引擎失败上屏＋重试', () => {
  const src = read('src/components/SandboxCanvas.tsx');

  it('注入失败不再只 console：错误进 state，重试重走 ensureDigitalJS', () => {
    expect(src).toContain('const [engineError, setEngineError] = useState<string | null>(null);');
    expect(src).toContain('const loadEngine = useCallback(');
    expect(src).toContain('setEngineError(errorText(e, 160));');
    expect(src).toContain('const retryEngine = (): void => { setEngineError(null); loadEngine(); };');
    expect(src).toContain('useEffect(() => { if (!engineReady) loadEngine(); }, [engineReady, loadEngine]);');
  });

  it('画布上摆一张可关可重试的错误脸', () => {
    expect(src).toContain('data-sb-engine-error role="alert"');
    expect(src).toContain('data-sb-engine-retry');
    expect(src).toContain("t('渲染引擎没能加载：{msg}', { msg: engineError })");
    expect(src).toContain("onClick={retryEngine}>{t('重试')}");
  });

  it('英文键在场', () => {
    expect(read('src/i18n/en.ts')).toContain("'渲染引擎没能加载：{msg}': 'The render engine could not load: {msg}',");
  });
});
