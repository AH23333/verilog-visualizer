import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R543·loomy-found F1（P1·卷二）：示例画廊成功腿补共盘表刷新拍。
 *
 * 病理（loomy 卷二定位）：`Home.tsx::openExample` 成功腿只有三件事——写盘回包、
 * requestIdeOpen 两发、注行。首页「编译画布」那节的源码清单只在挂载时拉一次
 * （useEffect 里 bridgeListSources）——刚写进 `examples/` 的那颗 .v 落了盘、
 * 开了格，回首页看清单还是旧的＝「落了盘但屏幕说没有」（R168「看着对其实丢」
 * 的首页版）。
 *
 * 修向（loomy 卷二一句话）：成功腿在注行之后补共盘表刷新（复用页面既有的
 * `bridgeListSources` 拉取臂，⛔ 新起第二套刷新）。
 *
 * 本册为静态源锚册（node 无 jsdom，React 组件 ⛔ 挂载——r458P1 同款测法）；
 * 行为级（真发到宿主边界＋落点上屏）归 tests/r402-open-doc-gate.cjs 假浏览器那案。
 */

const BODY_MARK = 'const openExample = async (fileName: string, source: string) =>';

function openExampleBody(): string {
  const h = read('src/app/Home.tsx');
  const i = h.indexOf(BODY_MARK);
  if (i < 0) throw new Error('openExample 函数体锚位漂移（Home.tsx）');
  const end = h.indexOf('\n  };', i);
  if (end < 0) throw new Error('openExample 函数体结束锚漂移');
  return h.slice(i, end);
}

function mountEffectBody(): string {
  const h = read('src/app/Home.tsx');
  const i = h.indexOf('useEffect(() => {');
  const j = h.indexOf('}, []);', i);
  if (i < 0 || j < 0) throw new Error('挂载 useEffect 锚位漂移（Home.tsx）');
  return h.slice(i, j);
}

describe('R543·loomy F1：openExample 成功腿共盘表刷新拍', () => {
  it('刷新拍在场：成功腿复用挂载那颗 bridgeListSources 臂把清单真拉上来', () => {
    const body = openExampleBody();
    expect(body, '成功腿要重拉源码清单（复用既有臂，⛔ 新起第二套）').toContain('bridgeListSources().then((r2: SourcesList) => { setSources(r2.sources); setSrcInfo({ total: r2.total, truncated: r2.truncated }); })');
  });

  it('刷新失败保旧清单且要说出来：⛔ setSources([]) 覆盖＋⛔ 静默吞（F9 判例）', () => {
    const body = openExampleBody();
    expect(body, '刷新失败要进现成 srcErr 失败脸（⛔ 静默）').toContain(".catch((e2) => { setSrcErr(why(e2)); });");
    expect(body, '刷新失败保旧清单（旧值仍真只是过时，⛔ 空数组抹掉有过的事实）').not.toContain('setSources([])');
  });

  it('刷新拍钉在成功腿内、注行之后（失败腿 ⛔ 刷：文件没写进去，刷新无意义）', () => {
    const body = openExampleBody();
    const atLine = body.indexOf("setExampleLine(t('示例已写入");
    const atRefresh = body.indexOf('bridgeListSources().then');
    const atCatch = body.indexOf('} catch (e) { setExampleErr(why(e)); }');
    expect(atLine, '注行锚在（示例已写入那句）').toBeGreaterThan(-1);
    expect(atRefresh, '刷新锚在').toBeGreaterThan(-1);
    expect(atCatch, '主失败腿锚在').toBeGreaterThan(-1);
    expect(atRefresh, '刷新拍在注行之后（先报落点，清单异步跟进）').toBeGreaterThan(atLine);
    expect(atRefresh, '刷新拍在 try 内、主 catch 之前（成功腿限定）').toBeLessThan(atCatch);
  });

  it('挂载拍原样双存：useEffect 那颗 bridgeListSources 臂不被本刀动（初次拉取照旧）', () => {
    const eff = mountEffectBody();
    expect(eff, '挂载拍初次拉取臂在场').toContain('bridgeListSources().then((r: SourcesList) =>');
    expect(eff, '挂载拍失败脸照旧（读不到≠没有文件，那句原话上屏）').toContain('setSrcErr(why(e));');
  });
});
