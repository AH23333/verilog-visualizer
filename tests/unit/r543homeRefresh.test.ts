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
 *
 * R546·loomy-found F8（P3·卷二·对答案批）：「打开示例」两壳开格同构锚。
 * loomy 卷二登记问「桌面壳 openExample 连开两格（src＋canvas）与扩展壳
 * 『打开示例』只开画布是否一致」——盘上对答案：**扩展壳同样双开**
 * （extension/src/examples.ts 的 showTextDocument 开文本编辑器＋compileAndShow
 * 开画布面板），登记描述与代码不符。本案静态锚钉住同构防两壳漂移
 * （一边改单开另一边忘改＝对齐面破）。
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
    expect(body, '刷新失败要进现成 srcErr 失败脸（⛔ 静默）').toContain(".catch((e2) => { setSrcErr(errorText(e2)); });");
    expect(body, '刷新失败保旧清单（旧值仍真只是过时，⛔ 空数组抹掉有过的事实）').not.toContain('setSources([])');
  });

  it('刷新拍钉在成功腿内、注行之后（失败腿 ⛔ 刷：文件没写进去，刷新无意义）', () => {
    const body = openExampleBody();
    const atLine = body.indexOf("setExampleLine(t('示例已写入");
    const atRefresh = body.indexOf('bridgeListSources().then');
    const atCatch = body.indexOf('} catch (e) { setExampleErr(errorText(e)); }');
    expect(atLine, '注行锚在（示例已写入那句）').toBeGreaterThan(-1);
    expect(atRefresh, '刷新锚在').toBeGreaterThan(-1);
    expect(atCatch, '主失败腿锚在').toBeGreaterThan(-1);
    expect(atRefresh, '刷新拍在注行之后（先报落点，清单异步跟进）').toBeGreaterThan(atLine);
    expect(atRefresh, '刷新拍在 try 内、主 catch 之前（成功腿限定）').toBeLessThan(atCatch);
  });

  it('挂载拍原样双存：useEffect 那颗 bridgeListSources 臂不被本刀动（初次拉取照旧）', () => {
    const eff = mountEffectBody();
    expect(eff, '挂载拍初次拉取臂在场').toContain('bridgeListSources().then((r: SourcesList) =>');
    expect(eff, '挂载拍失败脸照旧（读不到≠没有文件，那句原话上屏）').toContain('setSrcErr(errorText(e));');
  });

  it('F8 对答案：两壳「打开示例」双开同构（src 格⇔showTextDocument＋canvas 格⇔compileAndShow）', () => {
    const body = openExampleBody();
    expect(body, '桌面壳双开前半：src 格（⇔ 扩展壳 showTextDocument——Home.tsx 注释同构对照原话）').toContain("requestIdeOpen({ kind: 'src', path: r.path, name: r.path });");
    expect(body, '桌面壳双开后半：canvas 格（⇔ 扩展壳 compileAndShow 首帧自动编译）').toContain("requestIdeOpen({ kind: 'canvas', src: r.path, name: r.path });");
    const ex = read('extension/src/examples.ts');
    expect(ex, '扩展壳双开前半：showTextDocument 开文本编辑器（loomy 卷二 F8 登记说「只开画布」与盘上代码不符——此行在场即证）').toContain('showTextDocument(await vscode.workspace.openTextDocument(uri))');
    expect(ex, '扩展壳双开后半：compileAndShow 开画布面板').toContain('await compileAndShow(uri);');
  });

  it('c161 首页五张失败脸：共享 errorText 裁一行＋结构化句式（⛔ 本地 why 副本、⛔ 空泛「失败：」前缀）', () => {
    const body = read('src/app/Home.tsx');
    expect(body, '共享错误文本已入列').toContain("import { errorText } from './errorText';");
    expect(body, '本地 why helper 退役').not.toContain('const why =');
    expect(body, '新文档失败说清动作').toContain("<IdeError error={err} context=\"home\" title={t('新建文档失败')}");
    expect(body, '初始化失败先翻人话').toContain('const fail = initProjectFailure(initErr);');
    expect(body, '初始化工程失败说清动作').toContain("title={t('初始化工程失败')}");
    expect(body, '打开文件夹失败说清动作').toContain("<IdeError error={revealDirErr} context=\"home\" title={t('打开文件夹失败')}");
    expect(body, '示例加载失败说清动作').toContain("<IdeError error={exampleErr} context=\"home\" title={t('示例电路加载失败')}");
    expect(body, 'Verilog 清单读失败说清对象').toContain("<IdeError error={srcErr} context=\"home\" title={t('Verilog 清单没能读出来')}");
    expect(body, '空泛失败前缀不再上屏').not.toContain("t('失败：')");
  });
});
