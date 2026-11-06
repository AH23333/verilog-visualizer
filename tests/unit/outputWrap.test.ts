/**
 * UI 拉齐批 B43 闸：输出面板换行开关——
 *  ① 接线钉（输出 tab 专属钮＝codicon-word-wrap／aria-pressed 翻面／title 复用「切换自动换行」现键⛔ 新造）；
 *  ② pre 类交换（开＝原样 pre-wrap〔现行行为不破〕／关＝vv-bp-log-nowrap）＋样式锚（white-space: pre）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

describe('B43：输出换行开关', () => {
  const bp = readFile('src/app/BottomPanel.tsx');
  it('输出 tab 专属钮＋轻态本地（⛔ 为它开 store）＋aria-pressed 翻面', () => {
    expect(bp).toContain('data-workbench-output-wrap');
    expect(bp).toContain('codicon codicon-word-wrap');
    expect(bp).toContain('aria-pressed={outWrap}');
    expect(bp).toContain('onClick={() => setOutWrap((w) => !w)}');
    expect(bp).toContain('const [outWrap, setOutWrap] = useState(true);');
  });
  it('title 复用「切换自动换行」现键（⛔ 新造第二句）', () => {
    expect(bp).toContain("title={t('切换自动换行')} aria-label={t('切换自动换行')}");
  });
  it('pre 类交换（开＝原样／关＝nowrap 类）＋样式锚', () => {
    expect(bp).toContain("className={'vv-bp-log' + (outWrap ? '' : ' vv-bp-log-nowrap')}");
    const css = readFile('src/app/ide.css');
    expect(css).toContain('.vv-bp-log-nowrap { white-space: pre; }');
  });
});
