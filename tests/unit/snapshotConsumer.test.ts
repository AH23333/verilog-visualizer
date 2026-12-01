// R289／#191 消费端那颗尺：回退网从"程序知道"换成"用户按得到"。
//
// 五族判据，各对应一颗真缺陷的形状：
//  A 行为（假盘）：列得全・幽灵行看得见・退回自己也留版・"没留过"与"读不到"分得开・帽与坏行都报数。
//  B 名册同张：两颗新方法在**五处**都要在场（RPC_METHODS／apiRequired 三段／契约／桌面臂／扩展壳臂／前端三层）。
//    病根＝#133/#179 那一族"名册说罩了、那行走没走"——只改一处必红。
//  C 布局名册的主人：`.vv/snapshots` 与 `index.jsonl` 的字面串只许住在 shared 那颗（＋桌面镜像那颗，
//    由 D 的同值钉管着）。写侧与读侧各拼一遍＝网改了名而读的人不知道（#191 之所以是缺陷的理由）。
//  D 跨语言同值钉：shared 那颗主人 ⇔ 桌面 Rust 的字面串与保留帽（漂了＝两壳读同一本账答两句话）。
//  E（R300／#192）导出告示条＝回包那三颗的屏幕读者：脸数由盘上现算・版号由回包那颗数渲染・⛔ 手打数字。
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { SNAP_DIR_SEGMENTS, SNAPSHOT_INDEX_NAME, KEEP_SNAPSHOTS } from '../../shared/rollbackFacts';

const R = {
  ext: 'extension/src',
  tauri: 'src-tauri/src',
  root: '.',
};
const read = (p: string) => readFileSync(p.startsWith(R.root) ? p.slice(2) : p, 'utf8');
/** 只吃可执行码：抹掉行注释（普查只咬可执行码＝名册 1046 那条）。 */
const code = (src: string) => src.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\/!)\s?/.test(l)).join('\n');

describe('R289／#191 A 组·行为（扩展壳假盘）', () => {
  let vscode: any;
  const wsRoot = { uri: undefined as any };
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const uri = (p: string) => vscode.Uri.file(p);
  const seed = async (p: string, s: string) => { await vscode.workspace.fs.writeFile(uri(p), enc.encode(s)); };
  const readText = async (p: string) => dec.decode(await vscode.workspace.fs.readFile(uri(p)));
  const boot = async () => {
    vi.resetModules();
    vscode = await import('vscode');
    wsRoot.uri = uri('D:/proj');
    vscode.resetMachine({ workspaceFolders: [{ uri: wsRoot.uri, name: 'p', index: 0 }] });
    return await import('../../extension/src/rollback');
  };

  it('①覆盖两次＝列出两版，从新到旧、每颗 present', async () => {
    const { listSnapshotVersions } = await boot();
    const { writeWithSnapshotFs } = await import('../../extension/src/snapshots');
    await seed('D:/proj/a.djs', 'V1');
    await writeWithSnapshotFs(uri('D:/proj/a.djs'), enc.encode('V2'));   // 第一次覆盖＝留下 V1
    await writeWithSnapshotFs(uri('D:/proj/a.djs'), enc.encode('V3'));   // 第二次覆盖＝留下 V2
    const out = await listSnapshotVersions(wsRoot.uri, 'a.djs');
    expect(out.indexPresent, '留过版＝索引在场').toBe(true);
    expect(out.total, 'a.djs 被覆盖过两次＝两版').toBe(2);
    expect(out.versions.map((v) => v.seq), 'seq 从新到旧').toEqual([2, 1]);
    expect(out.versions.every((v) => v.present), '列出来的每颗槽都在').toBe(true);
    expect(out.versions[1].oldBytes, '最老那版记的是 V1→V2 的换掉字节').toBe(2);
    expect(out.keep, '保留帽由主人交回，⛔ 界面自己手打数字').toBe(KEEP_SNAPSHOTS);
  });

  it('②幽灵行：槽被抹掉＝present 翻假＋退它会喊"索引留着而槽已剪"', async () => {
    const { listSnapshotVersions, restoreSnapshot } = await boot();
    await seed('D:/proj/b.djs', 'B1');
    const { writeWithSnapshotFs } = await import('../../extension/src/snapshots');
    await writeWithSnapshotFs(uri('D:/proj/b.djs'), enc.encode('B2'));
    await writeWithSnapshotFs(uri('D:/proj/b.djs'), enc.encode('B3'));
    await vscode.workspace.fs.delete(uri(`D:/proj/.vv/snapshots/1/b.djs`), { useTrash: false });
    const out = await listSnapshotVersions(wsRoot.uri, 'b.djs');
    expect(out.total, '索引还留着两行').toBe(2);
    expect(out.versions.filter((v) => !v.present).length, '其中一颗的槽已不在＝看得见，⛔ 当成能退').toBe(1);
    let code = '';
    try { await restoreSnapshot(wsRoot.uri, 'b.djs', 1); } catch (e: any) { code = String(e.message || e); }
    expect(code, '退一颗已删的槽要拒单').toMatch(/\[API_NOT_FOUND\]/);
    expect(code, '拒单要说清是"索引留着而槽剪了"，⛔ 只说"查无"').toContain('索引里还留着');
    expect(await readText('D:/proj/b.djs'), '拒单那一枪⛔ 碰正文').toBe('B3');
  });

  it('③退回＝正文换回那一版，而这一枪自己也留版（退错了还能再退）', async () => {
    const { listSnapshotVersions, restoreSnapshot } = await boot();
    await seed('D:/proj/c.djs', 'C1');
    const { writeWithSnapshotFs } = await import('../../extension/src/snapshots');
    await writeWithSnapshotFs(uri('D:/proj/c.djs'), enc.encode('C2'));
    const before = await listSnapshotVersions(wsRoot.uri, 'c.djs');
    const r = await restoreSnapshot(wsRoot.uri, 'c.djs', before.versions[0].seq);
    expect(await readText('D:/proj/c.djs'), '换回上一版正文').toBe('C1');
    expect(r.created, '目标本来在场＝覆写而⛔ 新建').toBe(false);
    expect(r.snapshot, '退这一枪自己也走了网＝交出新版号').toBeTypeOf('number');
    expect(r.restoredFrom, '回包说出退自哪一版').toBe(before.versions[0].seq);
    const after = await listSnapshotVersions(wsRoot.uri, 'c.djs');
    expect(after.total, '退回之后可退的版多了一颗（当前那版被留下来了）').toBe(before.total + 1);
  });

  it('④从没留过＝indexPresent 假，⛔ 与"读不到"折成同一张脸', async () => {
    const { listSnapshotVersions } = await boot();
    const out = await listSnapshotVersions(wsRoot.uri, 'never.djs');
    expect(out.indexPresent, '索引档不在＝这工程从没覆盖过').toBe(false);
    expect([out.total, out.versions.length, out.unreadableRows], '空列表三颗数都该是 0').toEqual([0, 0, 0]);
  });

  it('⑤索引里读不懂的行报颗数（⛔ catch{continue} 吞掉＝#167 那一族）', async () => {
    const { listSnapshotVersions } = await boot();
    await seed('D:/proj/d.djs', 'D1');
    const { writeWithSnapshotFs } = await import('../../extension/src/snapshots');
    await writeWithSnapshotFs(uri('D:/proj/d.djs'), enc.encode('D2'));
    const idx = uri(`D:/proj/${SNAP_DIR_SEGMENTS.join('/')}/${SNAPSHOT_INDEX_NAME}`);
    const kept = dec.decode(await vscode.workspace.fs.readFile(idx));
    await vscode.workspace.fs.writeFile(idx, enc.encode(`{坏 JSON\n${kept}\n`));
    const out = await listSnapshotVersions(wsRoot.uri, 'd.djs');
    expect(out.unreadableRows, '那颗读不懂的行要数出来').toBe(1);
    expect(out.total, '能读的那行照常进列表').toBe(1);
  });

  it('⑥清单帽咬下去＝total 与列表长度分开说（R172 口径）', async () => {
    const { listSnapshotVersions } = await boot();
    await seed('D:/proj/e.djs', 'E0');
    const { writeWithSnapshotFs } = await import('../../extension/src/snapshots');
    for (let i = 1; i <= 4; i++) await writeWithSnapshotFs(uri('D:/proj/e.djs'), enc.encode(`E${i}`));
    const out = await listSnapshotVersions(wsRoot.uri, 'e.djs', 2);
    expect(out.versions.length, '帽下去的是列表长度').toBe(2);
    expect(out.total, '帽前那颗数⛔ 由列表长度算').toBe(4);
    expect(out.truncated, '帽咬下去了要单独说一句').toBe(true);
  });

  it('⑦路径判据与跳目录：穿越＝BAD_ARGS・`.vv/` 里退＝BAD_REQUEST・号不对＝BAD_ARGS', async () => {
    const { restoreSnapshot } = await boot();
    const grab = async (fn: () => Promise<unknown>) => { try { await fn(); return 'NO_THROW'; } catch (e: any) { return String(e.message || e); } };
    expect(await grab(() => restoreSnapshot(wsRoot.uri, '../secret/x.djs', 1)), '穿越要拒').toContain('[API_BAD_ARGS]');
    expect(await grab(() => restoreSnapshot(wsRoot.uri, 'D:/elsewhere/x.djs', 1)), '绝对形状要拒').toContain('[API_BAD_ARGS]');
    expect(await grab(() => restoreSnapshot(wsRoot.uri, '', 1)), '空 path 要拒').toContain('[API_BAD_ARGS]');
    // R476 随迁：R474 标题已改「.vv 里退」但实参还用 node_modules（旧尺漏网），现在
    // 完整性集只拦 .git/.vv；依赖目录放行用反向自证钉住（旧尺回潮＝BAD_REQUEST 即红）。
    expect(await grab(() => restoreSnapshot(wsRoot.uri, '.vv/x.djs', 1)), '完整性目录要拒').toContain('[API_BAD_REQUEST]');
    expect(await grab(() => restoreSnapshot(wsRoot.uri, 'node_modules/x.djs', 1)), '依赖目录该放行（R476）').not.toContain('[API_BAD_REQUEST]');
    expect(await grab(() => restoreSnapshot(wsRoot.uri, 'a.djs', 0)), 'seq=0⛔ 是版本号').toContain('[API_BAD_ARGS]');
  });
});

describe('R289／#191 B 组·名册同张（两处只改一处必红）', () => {
  const TWO = ['listSnapshots', 'restoreSnapshot'];
  const dispatch = () => read('extension/src/dispatch.ts');
  const protocol = () => read('src-tauri/src/protocol.rs');

  it('①两颗在扩展壳五处都在：RPC_METHODS／两臂／RPC_SCHEMAS', () => {
    for (const m of TWO) {
      expect(dispatch(), `${m} 没进 RPC_METHODS＝名册①先红`).toContain(`'${m}'`);
      expect(dispatch(), `${m} 没有 case 臂`).toContain(`case '${m}':`);
      expect(dispatch(), `${m} 没有 RPC_SCHEMAS 那颗`).toContain(`  ${m}: {`);
      expect(protocol(), `桌面 dispatch 少了 "${m}" 臂`).toContain(`"${m}" =>`);
    }
  });

  it('②必填与形状三段都跟着：apiRequired.methods/required/argTypes ⇔ 两壳', () => {
    const req = JSON.parse(read('shared/apiRequired.json'));
    for (const m of TWO) {
      expect(req.methods, `${m} 没进 methods 名册`).toContain(m);
      expect(Object.keys(req.required), `${m} 没进 required 段`).toContain(m);
      expect(Object.keys(req.argTypes), `${m} 没进 argTypes 段`).toContain(m);
    }
    expect(req.required.restoreSnapshot, 'restore 必填＝path+seq').toEqual(['path', 'seq']);
    expect(req.argTypes.restoreSnapshot.seq, 'seq 是数字形状').toBe('number');
  });

  it('③契约两支都在场且开 rpc+mcp 面（R503·#193 全刀翻案：R327 逃生门按原文启用——回退那颗带审批）', () => {
    const c = JSON.parse(read('extension/api/vv-api.defaults.json'));
    for (const m of TWO) {
      const id = `host.${m}`;
      expect(c.tools[id], `${id} 没上契约`).toBeTruthy();
      expect(c.tools[id].surfaces, `${id} 两面都要在（R503 起 mcp 面开）`).toEqual(['rpc', 'mcp']);
      expect(c.tools[id].returns, `${id} 的 returns 不说＝调用方只能猜键名`).toBeTruthy();
    }
    expect(c.tools['host.restoreSnapshot'].perm, '退一版＝写面').toBe('file-write');
    expect(c.tools['host.restoreSnapshot'].requiresApproval, 'R503：mcp 面每枪 HITL（与 fs.writeTextFile 同一套事实形＋审批）').toBe(true);
    expect(c.tools['host.listSnapshots'].idempotent, '列版本＝幂等只读').toBe(true);
  });

  it('④前端都接：ProjectHost 声明／vscodeHost 实现／browserHost 防御位／钩子真调用・两页真挂', () => {
    const CALL: Record<string, string> = {
      listSnapshots: `rpc<SnapshotList>('listSnapshots', { path })`,
      restoreSnapshot: `rpc<SnapshotRestore>('restoreSnapshot', { path, seq })`,
    };
    for (const m of TWO) {
      expect(read('src/lib/host/host.ts'), `${m} 没进 ProjectHost 面`).toContain(`${m}(`);
      // 泛型那颗必须是**命名接口**（内联对象带分号会截断 vscodeShell 的抽取＝宿主名册多一颗"没人调"）
      expect(read('src/lib/host/vscodeHost.ts'), `${m} 没接成这句 rpc 调用`).toContain(CALL[m]);
      expect(read('src/lib/host/browserHost.ts'), `${m} 没留防御位`).toContain(`nope('${m}')`);
    }
    // R297／#195：那一发真调用从 DocApp 搬进 `useSnapshots`（编译画布是第二张脸，同一件事⛔ 写两份）
    const hook = read('src/hooks/useSnapshots.ts');
    expect(hook, '那张脸⛔ 真调用 listSnapshots').toContain('h.listSnapshots(name)');
    expect(hook, '退回那一发⛔ 接住').toContain('h.restoreSnapshot(name, seq)');
    expect(hook, '退回后要重拉清单（退完还能再退＝本文件 A 组③ 那一格的界面腿）').toContain('.then(() => pull(name))');
    for (const [f, why] of [['src/doc/DocApp.tsx', '文档画布'], ['src/canvas/CanvasApp.tsx', '编译画布']] as const) {
      const page = read(f);
      expect(page, `${why}⛔ 用那颗状态的唯一主人`).toContain('useSnapshots(');
      expect(page, `${why} 没挂那颗入口（坐标／选择器只许住 SnapshotEntry）`).toContain('<SnapshotEntry');
    }
    expect(read('src/doc/DocApp.tsx'), '退回后要交宿主重推 init（⛔ 在页面里假装换好了正文）')
      .toContain('onRestored: () => bridgeOpenDoc(');
    expect(read('src/canvas/CanvasApp.tsx'), '这张画布的正文由画布现读＝退完那一拍要自己重编译一遍')
      .toContain('onRestored: () => runSelfCompile()');
  });

  /**
   * R295／#194：退回那一刻要先掐掉**还没推出去的那一发自动保存**（R297 起这件事分两半住：
   * 「掐什么」在调用方交出的 `beforeRestore` 里，「先掐再发枪」那个顺序由钩子保证一次）。
   * X18（20 号档·2026-11-20）把文档页的病根连根拔：DocApp 的 handleCommit 从 300ms debounce
   * 改成 **commit 即推**——「还没推出去的那一发」不再存在，DocApp 不再交 `beforeRestore`。
   * 钩子的顺序纪律仍钉死（那张脸将来有第二颗消费端时它先站岗）：掐的动作必须排在发枪之前。
   */
  it('⑤退回钩子的顺序纪律：beforeRestore 恒先于发枪；X18 后文档页 commit 即推＝那发未推的自动保存不存在了', () => {
    const hook = code(read('src/hooks/useSnapshots.ts'));
    const at = hook.indexOf('const restore = useCallback');
    expect(at, '找不到那颗 restore＝本格的锚要跟着那张脸改').toBeGreaterThan(-1);
    const body = hook.slice(at, at + 900);
    const hand = body.indexOf('cfg.current.beforeRestore?.()');
    const send = body.indexOf('getHost().then((h) => h.restoreSnapshot(name, seq))');
    expect(hand, '钩子⛔ 发枪前先让调用方掐掉东西＝R295 那颗竞态又回来了').toBeGreaterThan(-1);
    expect(send, '钩子没发退回那一枪（本格的顺序判据失去对象）').toBeGreaterThan(-1);
    // 那一发 edit 是在 `getHost()` 那条链里发出去的⇒取消必须排在**这条链起手之前**；
    // 反过来⛔ 管它排在 setBusySeq 前还是后（那种挪法是良性重构，钉住＝把我的写法当判据）。
    expect(hand < send, `掐那一发必须排在退回那一枪起手之前（hand@${hand} send@${send}）＝先发就晚了一步`).toBe(true);
    // X18 正身（文档页那一半）：commit 即推——「未推的那一发」不再积压在窗里，R295 的竞态前提连根消。
    const doc = code(read('src/doc/DocApp.tsx'));
    expect(doc, 'debounce 复辟＝「未推的那发」跟着复活（R295 那族病门重开）').not.toMatch(/debounceRef/);
    expect(doc, '文档页不再交 beforeRestore（它的对象已被 X18 摘掉，留着＝死代码）').not.toMatch(/beforeRestore/);
    const hc = doc.indexOf('const handleCommit');
    expect(hc, '找不到 handleCommit＝X18 的锚要跟着改').toBeGreaterThan(-1);
    const hcBody = doc.slice(hc, hc + 500);
    expect(hcBody, 'commit 即推（edit 那发当场出发）').toMatch(/postMessage\(\{ vvh: 'doc', op: 'edit', docName: docNameRef\.current, baseRevision: docRevisionRef\.current, content: json \}\)/);
    expect(hcBody, 'commit 到推之间⛔ 再开异步窗').not.toMatch(/setTimeout/);
  });
});

describe('R289／#191 C/D 组·布局名册有主人＋跨语言同值钉', () => {
  it('①扩展壳两档⛔ 再手拼 `.vv/snapshots` 与 index 名（只吃可执行码）', () => {
    for (const f of ['extension/src/snapshots.ts', 'extension/src/rollback.ts']) {
      const src = code(read(f));
      expect(src.includes(`'index.jsonl'`), `${f} 还自己拼索引名＝布局有了第二颗主人`).toBe(false);
      expect(src.includes(`'.vv'`), `${f} 还自己拼 .vv＝布局有了第二颗主人`).toBe(false);
      expect(src, `${f} 必须吃 shared 那颗主人`).toContain('SNAPSHOT_INDEX_NAME');
      expect(src, `${f} 的 .vv/snapshots 由名册给`).toContain('SNAP_DIR_SEGMENTS');
    }
  });

  it('②同值钉：shared 主人 ⇔ 桌面 Rust 字面（漂了＝读的人找不到写的地方）', () => {
    const rs = code(read('src-tauri/src/snapshots.rs'));
    expect(rs, 'Rust 索引名与 shared 分岔').toContain(`INDEX_NAME: &str = "${SNAPSHOT_INDEX_NAME}"`);
    expect(rs, 'Rust 的 .vv/snapshots 与 shared 分岔')
      .toContain(`root.join("${SNAP_DIR_SEGMENTS[0]}").join("${SNAP_DIR_SEGMENTS[1]}")`);
    expect(rs, 'Rust 保留帽与 shared 分岔').toContain(`KEEP_SNAPSHOTS: usize = ${KEEP_SNAPSHOTS}`);
  });

  it('③消费端两臂都过网，⛔ 另写一份落盘（退回这一枪自己也留版）', () => {
    expect(code(read('extension/src/rollback.ts')), 'TS 退回没走网＝当前版当场消失')
      .toContain('writeWithSnapshotFs(target, bytes)');
    const rs = code(read('src-tauri/src/rollback.rs'));
    expect(rs, 'Rust 退回没走网＝当前版当场消失')
      .toContain('crate::snapshots::write_with_snapshot(root, &target, &bytes)');
  });
});

/**
 * R300／#192 那半颗：`saveExportFile` 回包对象化之后，**屏幕**要成为那三颗的读者。
 *
 * 现读起因：R293 量到宿主已经算好"这一枪盖掉的旧文留在第几版"，而画布那句"已导出：X"⛔ 带它＝
 * 网在盘上留了版、屏幕上没人说（与 #193「回包把算好的键手抄丢了」同一族的另一头：键在场而⛔ 有人读）。
 * ⚠ 脸数由**盘上现算**（⛔ 我手抄两张——导出入口哪天多挂一张，这格要自己变红＝名册 820／866）。
 */
describe('R300／#192·导出告示条念回包那三颗（落点／取消／版号各说一件事）', () => {
  const REPO = join(__dirname, '..', '..');
  const walk = (dir: string, out: string[] = []): string[] => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name.startsWith('.')) continue;
      const abs = join(dir, name);
      if (statSync(abs).isDirectory()) walk(abs, out);
      else if (/\.(ts|tsx)$/.test(name)) out.push(abs.replace(/\\/g, '/'));
    }
    return out;
  };
  // 脸＝**真把落点渲染上屏**那一行（按 `t('…已导出：{path}', { path: r.savedAs })` 的调用形状认）。
  // ⚠ ⛔ 按「文案里有没有那颗词」筛：英文表 `src/i18n/en.ts` 也含 `已导出：{path}`，而它⛔ 是一张脸（第一跑就把它数进去了＝3 颗）。
  const FACE = /t\('[^']*已导出：\{path\}', \{ path: r\.savedAs \}\)/;
  const sayers = walk(join(REPO, 'src')).filter((f) => FACE.test(code(readFileSync(f, 'utf8'))));

  it('①念落点的脸数由盘上现算（本仓现读＝编译画布＋沙盒画布两张，⛔ 手抄进这格）', () => {
    expect(sayers.length, '告示条那张脸没了两张（抽取静默停止匹配＝这把尺先聋，名册 485）').toBe(2);
    expect(sayers.map((f) => f.slice(REPO.length + 1).replace(/\\/g, '/')).filter((f) => !/CanvasApp|SandboxCanvas/.test(f)), '冒出第三张念落点的脸＝要同批配这格').toEqual([]);
  });

  it('②每张脸都把回包那颗版号念上屏（⛔ 手打数字，⛔ 只在盘上留版而屏幕哑着）', () => {
    for (const f of sayers) {
      const src = code(readFileSync(f, 'utf8'));
      const rel = f.slice(REPO.length + 1).replace(/\\/g, '/');
      expect(src, `${rel} 覆盖了档而⛔ 说第几版＝那颗键在这张脸上没读者`).toContain('r.snapshot !== null');
      expect(src, `${rel} 那句版本话⛔ 由回包那颗数渲染（换了来源＝这格要说）`)
        .toContain("t('（覆盖了那份档，旧文留在第 {n} 版）', { n: r.snapshot })");
      expect(src, `${rel} 手打版号＝第几版由宿主算，画布⛔ 猜`).not.toMatch(/旧文留在第 \d/);
    }
  });
});

describe('删除前快照臂（2026-11-04 用户拍板：工程内删除免弹窗的前提——快照不可用＝降级仍需确认）', () => {
  let vscode: any;
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const uri = (p: string) => vscode.Uri.file(p);
  const boot = async () => {
    vi.resetModules();
    vscode = await import('vscode');
    vscode.resetMachine({ workspaceFolders: [{ uri: uri('D:/p'), name: 'p', index: 0 }] });
    return await import('../../extension/src/snapshots');
  };
  const seed = (p: string, s: string | number[]) => {
    const k = uri(p).path.toLowerCase();
    vscode.state.files.set(k, typeof s === 'string' ? enc.encode(s) : new Uint8Array(s));
    // 直写 Map 绕过了桩 writeFile 的 markParents——父链目录要自己登记（目录 stat 靠 dirs 集）
    let par = k.replace(/\/[^/]+$/, '');
    while (par && !vscode.state.dirs.has(par)) { vscode.state.dirs.add(par); par = par.replace(/\/[^/]+$/, ''); }
  };
  const readSnap = async (rel: string): Promise<string | null> => {
    const key = [...vscode.state.files.keys()].find((k) => k.includes('/.vv/snapshots/') && k.endsWith('/' + rel));
    return key ? dec.decode(vscode.state.files.get(key)!) : null;
  };

  it('文件留版：原文逐字进槽＋index 落 op:delete 行（槽号回交）', async () => {
    const { snapshotBeforeDelete } = await boot();
    seed('D:/p/old.v', 'module old; endmodule\n');
    const r = await snapshotBeforeDelete(uri('D:/p/old.v'));
    expect(r.degraded).toBeNull();
    expect(r.seq, '留版必须交出槽号').toBeGreaterThanOrEqual(1);
    expect(await readSnap('old.v'), '快照槽里必须有被删内容的逐字副本').toBe('module old; endmodule\n');
    const idxKey = [...vscode.state.files.keys()].find((k) => k.endsWith('index.jsonl'))!;
    const idx = dec.decode(vscode.state.files.get(idxKey)!);
    expect(idx).toContain('"op":"delete"');
    expect(idx).toContain('"rel":"old.v"');
  });

  it('目录整棵留版：两文件同 seq 同槽树，子路径逐字在档', async () => {
    const { snapshotBeforeDelete } = await boot();
    seed('D:/p/pkg/a.v', 'module a; endmodule\n');
    seed('D:/p/pkg/sub/b.v', 'module b; endmodule\n');
    const r = await snapshotBeforeDelete(uri('D:/p/pkg'));
    expect(r.degraded).toBeNull();
    expect(await readSnap('pkg/a.v')).toBe('module a; endmodule\n');
    expect(await readSnap('pkg/sub/b.v'), '子目录成员必须随整棵留版').toBe('module b; endmodule\n');
  });

  it('降级三情形各报各的因＋盘上零快照槽：二进制／超帽／目录里含二进制成员', async () => {
    const { snapshotBeforeDelete } = await boot();
    seed('D:/p/bin.dat', [0x50, 0x4b, 0x00, 0x00, 0x41]);   // 前 8KB 见 NUL＝二进制
    const r1 = await snapshotBeforeDelete(uri('D:/p/bin.dat'));
    expect(r1.seq).toBeNull();
    expect(r1.degraded, '二进制要说出是二进制').toContain('二进制');
    seed('D:/p/big.v', 'a'.repeat(2 * 1024 * 1024 + 1));
    const r2 = await snapshotBeforeDelete(uri('D:/p/big.v'));
    expect(r2.degraded, '超帽要说出超帽').toContain('2MB');
    seed('D:/p/mixed/ok.v', 'module ok; endmodule\n');
    seed('D:/p/mixed/bad.dat', [0x00, 0x01]);
    const r3 = await snapshotBeforeDelete(uri('D:/p/mixed'));
    expect(r3.seq, '目录里一颗留不了版＝整颗降级（快照不完整＝回退网有洞）').toBeNull();
    expect(r3.degraded).toContain('bad.dat');
    const snapKeys = [...vscode.state.files.keys()].filter((k) => k.includes('/.vv/snapshots/') && !k.endsWith('index.jsonl'));
    expect(snapKeys, '降级三情形盘上不许留半个快照槽（留了＝退回到不完整版）').toEqual([]);
  });
});
