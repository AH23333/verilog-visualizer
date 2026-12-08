/**
 * R291：批次写面中途失败时，"已经落了哪几颗"必须说得出——两壳一句、且那句在**句首**。
 *
 * 病根（现读，⛔ 推测）：`copyToSandbox`／`importLegacyData` 都是**整批逐颗**落盘。两壳早已把
 * "整批先验完再动盘"修好（R233），但**写**那一圈仍然一颗一颗走：第 N 颗撞上盘满／只读／被占用时，
 * 前 N-1 颗已经留在用户的工程里，而旧那句只有「写入沙盒失败: …」——用户读成"这一发没成"，
 * 再按一次 `unique_name` 就多出 `(2)` 重名副本。屏幕上 `CanvasApp` 还把宿主那句截到 80 颗字，
 * 所以事实必须放句首（放句尾＝最要紧那半颗被切掉）。
 *
 * 判据分四族：A 成对夹具（两壳逐字同文）／B 那颗渲染自己的边界／C **真打**扩展壳那两条臂／
 * D 接线与"第三真源"（⛔ 手打句子的地方、桌面模块挂没挂上、那颗帽两壳同值）。
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { renderPartialWrite, withPartialWrite, PARTIAL_NAME_CAP } from '../../shared/partialWriteFacts';

const FIXTURE = JSON.parse(readFileSync('shared/partialWriteFixtures.json', 'utf8'));
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';
const APP_ROOT = 'D:/vv-studio';                      // 扩展 uri 落在 appRoot 里＝内置扩展那一档（`boot` 同口径）
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';
const ROOT = 'D:/pw';

/** 只吃可执行码：抹掉行注释与块注释的起始/结束行（普查只咬可执行码＝名册 1046 那条）。 */
const code = (src: string) => src.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*|\*\/)/.test(l)).join('\n');

/** 真起一次宿主：注册表由 `activate` 装载，少了它 `dispatch` 只会回 `[API_NOT_REGISTERED]`（本批第一跑就撞在这上面）。 */
const bootDispatch = async () => {
  vi.resetModules();
  const vscode: any = await import('vscode');
  process.env.VV_MCP = 'off';                            // ⛔ 碰真命名管道（MCP 判据另有那颗档）
  vscode.resetMachine({
    appRoot: APP_ROOT,
    workspaceFolders: [{ uri: vscode.Uri.file(ROOT), name: 'pw', index: 0 }],
  });
  const ext = await import('../../extension/src/extension');
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
  const context = {
    subscriptions: [] as any[],
    extensionUri: vscode.Uri.file(EXT_DIR),
    extensionPath: EXT_DIR,
    globalStorageUri: vscode.Uri.file(GLOBAL_HOME),
    extensionMode: 1,
  };
  ext.activate(context as any);
  await new Promise((r) => setTimeout(r, 0));            // 等装载 webview 那一发 promise
  const { dispatch } = await import('../../extension/src/dispatch');
  return { vscode, dispatch, context };
};

describe('R291 A·成对夹具：桌面与 TS 必须交回逐字相同的串', () => {
  it('①夹具至少五案，且 TS 主人对每一案都交回那颗**整串**（⛔ 只比片段）', () => {
    const cases = FIXTURE.cases as any[];
    expect(cases.length, '成对夹具只剩 ' + cases.length + ' 案＝这颗尺瞎了').toBeGreaterThanOrEqual(5);
    for (const c of cases) {
      const got = c.kind === 'compose'
        ? withPartialWrite(String(c.reason), c.facts)
        : renderPartialWrite(c.facts);
      expect(got, `案[${c.name}]`).toBe(c.note);
    }
  });

  it('②桌面那颗镜像读的是**同一张**表（⛔ 第二真源＝两壳各抄一遍夹具）', () => {
    const rust = readFileSync('src-tauri/src/partial_write.rs', 'utf8');
    expect(rust, '桌面镜像没吃 shared 那颗夹具＝两壳会各漂各的').toContain('include_str!("../../shared/partialWriteFixtures.json")');
  });
});

describe('R291 B·那颗渲染自己的边界', () => {
  it('③一颗都没落＝空串；compose 那支原样交回原因（⛔ 在句首挂孤零零的分隔号）', () => {
    expect(renderPartialWrite({ requested: 3, landed: [] })).toBe('');
    expect(withPartialWrite('导入失败: permission denied', { requested: 4, landed: [] })).toBe('导入失败: permission denied');
  });

  it('④分母比分子小＝抬到实数（「已落成 2/1 颗」那种句子只会让人怀疑工具坏了）', () => {
    expect(renderPartialWrite({ requested: 1, landed: ['x.djs', 'y.djs'] })).toContain('已落成 2/2 颗：');
  });

  it('⑤点名到那颗帽为止，而少报的那几颗由总数补上（正件＝真的超帽）', () => {
    const landed = Array.from({ length: PARTIAL_NAME_CAP + 2 }, (_, i) => `p${i + 1}.djs`);
    const s = renderPartialWrite({ requested: 9, landed });
    expect(s).toContain(`已落成 ${landed.length}/9 颗：`);
    expect(s).toContain(`…（共 ${landed.length} 颗）`);
    expect(s).not.toContain(`p${PARTIAL_NAME_CAP + 1}.djs`);
  });

  it('⑥事实必须在**句首**（屏幕上那句被截到 80 颗字，放句尾＝最要紧那半颗被切掉）', () => {
    const s = withPartialWrite('写入沙盒失败: os error 28', { requested: 2, landed: ['k.djs'] });
    expect(s.startsWith('已落成 1/2 颗：'), s).toBe(true);
    expect(s.slice(0, 80), '被那颗 80 帽截断之后仍然说得出落了哪颗').toContain('已落成 1/2 颗：k.djs');
  });
});

describe('R291 C·真打扩展壳那两条臂（假盘的钉子＝failWrites）', () => {
  it('⑦复制到沙盒第二颗被挡＝抛出的那句以「已落成 1/2」开头并点名第一颗', async () => {
    const { vscode, dispatch, context } = await bootDispatch();
    vscode.state.failWrites = ['part1'];
    await expect(dispatch(context as any, 'copyToSandbox', {
      files: [
        { name: 'demo/demo_sandbox', content: '{"cells":[]}' },
        { name: 'demo/part1', content: '{"cells":[]}' },
      ],
    })).rejects.toThrow(/已落成 1\/2 颗：demo\/demo_sandbox\.djs/);
    // 第一颗**真的**落在盘上＝那句不是编的（正件问落点而⛔ 问颗数）
    const landedKey = vscode.Uri.file(`${ROOT}/demo/demo_sandbox.djs`).path.toLowerCase();
    expect(vscode.state.files.has(landedKey), '说落了第一颗＝盘上得有那一颗').toBe(true);
    const blockedKey = vscode.Uri.file(`${ROOT}/demo/part1.djs`).path.toLowerCase();
    expect(vscode.state.files.has(blockedKey), '被挡那一颗⛔ 被算进"已落成"').toBe(false);
  });

  it('⑧正件：一颗都没被挡＝回包照旧是名字数组，屏幕上那句⛔ 出现（失败脸⛔ 混进成功路）', async () => {
    const { dispatch, context } = await bootDispatch();
    const outArr = await dispatch(context as any, 'copyToSandbox', {
      files: [
        { name: 'ok/ok_sandbox', content: '{"cells":[]}' },
        { name: 'ok/partA', content: '{"cells":[]}' },
      ],
    }) as string[];
    expect(outArr.length, '两颗都落').toBe(2);
    expect(JSON.stringify(outArr), '成功那一发⛔ 带"已落成"那句').not.toContain('已落成');
  });

  it('⑨旧档迁移第二颗被挡＝同一句话形状（同一颗主人、两条臂）', async () => {
    const { vscode, dispatch, context } = await bootDispatch();
    vscode.state.modalChoice = '允许';        // 这颗要点头（闸④）：闸先于形状，不点头根本走不到实现体
    vscode.state.failWrites = ['old2'];
    await expect(dispatch(context as any, 'importLegacyData', {
      items: [
        { name: 'old1', content: 'A', key: 'k1' },
        { name: 'old2', content: 'B', key: 'k2' },
      ],
    })).rejects.toThrow(/已落成 1\/2 颗：old1\.v/);
    expect(vscode.state.files.has(vscode.Uri.file(`${ROOT}/old1.v`).path.toLowerCase())).toBe(true);
  });
});

describe('R291 D·接线与"第三真源"', () => {
  it('⑩两壳的批次写面都真的过那颗主人（扩展四处；桌面五处＝两处落盘＋三处写表〔UI-92 补子部件键〕；⛔ 定义了没人接）', () => {
    const ts = code(readFileSync('extension/src/dispatch.ts', 'utf8'));
    const rust = code(readFileSync('src-tauri/src/protocol.rs', 'utf8'));
    expect((ts.match(/rewrapWithLanded\(e, /g) || []).length, '扩展壳接了几处').toBe(4);
    expect((rust.match(/partial_write::with_sentence\(/g) || []).length, '桌面接了几处').toBe(5);
  });

  it('⑪桌面那颗模块挂在 main.rs 上（写了档忘了 `mod`＝cargo 那边⛔ 编译过这一维）', () => {
    const main = code(readFileSync('src-tauri/src/main.rs', 'utf8'));
    expect(main).toContain('mod partial_write;');
  });

  it('⑫那句只许住在主人那里：两壳实现⛔ 手打「已落成」（第三真源＝两壳各抄一遍句子）', () => {
    for (const p of ['extension/src/dispatch.ts', 'src-tauri/src/protocol.rs', 'src-tauri/src/partial_write.rs']) {
      const body = code(readFileSync(p, 'utf8'));
      if (p.endsWith('partial_write.rs')) {
        expect(body, '桌面镜像那句必须与夹具逐字对过（这里只问在场）').toContain('已落成');
        continue;
      }
      expect(body, `${p} 里手打了句子＝多了一颗真源`).not.toMatch(/已落成/);
    }
  });

  it('⑬那颗"最多点几颗"的帽两壳同值（桌面是 Rust 常数，漂了没人知道＝#138 那一族）', () => {
    const rust = readFileSync('src-tauri/src/partial_write.rs', 'utf8');
    const m = rust.match(/pub\(crate\) const NAME_CAP: usize = (\d+);/);
    expect(m, '桌面那颗 NAME_CAP 的形状变了＝这颗尺自己要改').not.toBeNull();
    expect(Number(m![1]), '两壳的点名帽同值').toBe(PARTIAL_NAME_CAP);
  });
});
