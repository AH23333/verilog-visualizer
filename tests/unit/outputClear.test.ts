/**
 * UI 拉齐批 B51 闸：输出面板清空（VS Code Output「Clear Output」）——
 *  ① 接线钉（输出 tab 专属钮＝codicon-clear-all／title·aria「清空输出」／无内容禁用）；
 *  ② 视图级口径钉（outLogShown 派生——留档文件不动〔⛔ 装成删日志〕；snap 换身份自动回真
 *    〔deps [snap] 的 reset effect——下一次编译/手动刷新拿回真档〕；清空连带查找活动位归零）；
 *  ③ 派生链同源钉（findHits/splitByHits 全吃 outLogShown——⛔ 查找还查着被清掉的文本）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

describe('B51 ①：清空钮接线钉', () => {
  const bp = readFile('src/app/BottomPanel.tsx');
  it('输出 tab 专属钮＋图标＋title/aria 同键＋无内容禁用', () => {
    expect(bp).toContain('data-workbench-output-clear');
    expect(bp).toContain('codicon codicon-clear-all');
    expect(bp).toContain("title={t('清空输出')} aria-label={t('清空输出')}");
    expect(bp).toContain("aria-disabled={outLogShown === '' || undefined}");
    expect(bp).toContain("if (outLogShown === '') return;");
  });
});

describe('B51 ②：视图级口径钉', () => {
  const bp = readFile('src/app/BottomPanel.tsx');
  it('清空＝本地轻态（⛔ 为它动留档/开 store）＋显示档派生', () => {
    expect(bp).toContain('const [outCleared, setOutCleared] = useState(false);');
    // B62：显示档分路（视图级清只管编译路——agent/系统两路的 Clear 语义各归各家）
    expect(bp).toContain("const outLogShown = outChannel === 'compile' && outCleared ? '' : channelRaw;");
    expect(bp).toContain('if (outChannel === \'agent\') clearAgentChannel();');
    expect(bp).toContain('else { setOutCleared(true); }');
  });
  it('snap 换身份自动回真（下一次编译/手动刷新拿回真档——⛔ 清了永远瞎）', () => {
    expect(bp).toContain('useEffect(() => { setOutCleared(false); }, [snap]);');
  });
});

describe('B51 ③：派生链同源钉', () => {
  const bp = readFile('src/app/BottomPanel.tsx');
  it('查找/切片全吃显示档（⛔ 清空了还查得着被清的文本）', () => {
    expect(bp).toContain('findHits(outLogShown, outQuery)');
    expect(bp).toContain('splitByHits(outLogShown, outFound.hits)');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'清空输出': 'Clear Output',");
  });
});
