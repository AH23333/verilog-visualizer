/**
 * RT-21② 尺：凭据档拒读（红队实证 sk-RT21-SECRET-KEY-9999 被 res.readProjectFile 读出）——
 *  ① 名单镜像钉（实现与 shared/credentialFiles.json 同值——⛔ 各写一套漂移）；
 *  ② 夹具成对判（同一张表 cases 真跑判官——cargo 侧同表喂桌面〔Rust 线〕）；
 *  ③ 拒读钉（NOT_GRANTED 码＋hint 骨头「需要看请你自己在编辑器里打开」一字不差＋⛔ 带内容）；
 *  ④ 三挡点接线钉（readProjectFile 最前挡〔⛔ stat〕／searchProject 跳过不读不计／快照双挡
 *    〔writeWithSnapshotFs ⛔ 留版＋collectDeleteSnapshot 降级〕）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { credentialSegmentOf, isCredentialPath, throwCredentialRefused } from '../../extension/src/credentialGuard';

const read = (p: string): string => readFileSync(join(__dirname, '..', '..', p), 'utf8');

describe('RT-21② ①：名单镜像（实现 ⇔ shared 表同值——漂移即红）', () => {
  const table = JSON.parse(read('shared/credentialFiles.json')) as { exact: string[]; prefixes: string[]; suffixes: string[] };
  it('三族名单同值（表是主人——实现镜像）', () => {
    const guard = read('extension/src/credentialGuard.ts');
    for (const n of table.exact) expect(guard, `exact 缺 ${n}`).toContain(`'${n}'`);
    for (const p of table.prefixes) expect(guard, `prefixes 缺 ${p}`).toContain(`'${p}'`);
    for (const e of table.suffixes) expect(guard, `suffixes 缺 ${e}`).toContain(`'${e}'`);
    expect(table.exact, 'RT-21 实证两颗本体在册').toEqual(expect.arrayContaining(['.env', 'opencode.json']));
  });
});

describe('RT-21② ②：夹具成对判（同一张表真跑判官）', () => {
  const table = JSON.parse(read('shared/credentialFiles.json')) as { cases: Array<{ path: string; hit: boolean; why?: string }> };
  it('全案过（hit 命中／false 放过——边界案一颗不歪）', () => {
    expect(table.cases.length, '夹具案数（覆盖面——太少＝闸形同虚设）').toBeGreaterThanOrEqual(15);
    for (const c of table.cases) {
      const hit = credentialSegmentOf(c.path) !== null;
      expect(hit, `「${c.path}」判${c.hit ? '拒' : '放'}${c.why ? `（${c.why}）` : ''}`).toBe(c.hit);
    }
  });
  it('末段判（⛔ 目录位置连坐——`.env/` 目录下的普通文件照过；快照副本末段天然封）', () => {
    expect(isCredentialPath('.env/config.v'), '目录名 .env 不连坐（判定只看档名＝末段）').toBe(false);
    expect(isCredentialPath('.vv/snapshots/3/.env'), '快照副本＝泄漏后门（末段 .env 天然封）').toBe(true);
    expect(isCredentialPath('sub/id_ed25519')).toBe(true);
    expect(isCredentialPath('src/top.v')).toBe(false);
  });
});

describe('RT-21② ③：拒读钉（码/句/不带内容）', () => {
  it('CREDENTIAL_FILE 抛（两壳同码——Rust 侧同款）＋hint 骨头一字不差＋message 点名段 ⛔ 带内容字节', () => {
    // 拒抛捕获（TS 5.8 CFA 会把 try/catch 赋值的变量窄成 never——IIFE 返回式绕开，语义同一颗）
    const err = ((): { code?: string; message?: string; hint?: string } | null => {
      try { throwCredentialRefused('.env', '.env'); return null; } catch (e) { return e as { code?: string; message?: string; hint?: string }; }
    })();
    expect(err?.code).toBe('CREDENTIAL_FILE');
    expect(err?.message).toContain('[API_CREDENTIAL_FILE]');
    expect(err?.message).toContain('凭据档');
    expect(err?.hint).toContain('需要看请你自己在编辑器里打开');
    expect(err?.hint, '硬闸不能用 grants 批（误指 grants＝教 agent 去自批）').toContain('不能用 grants 批');
  });
  it('码在词表在册（ToolError union——⛔ 词表分岔）＋verdictFor 映射 denied（政策性拒）', () => {
    const reg = read('extension/src/toolRegistry.ts');
    expect(reg).toContain("'CREDENTIAL_FILE'");
    const verdicts = read('shared/apiVerdicts.ts');
    expect(verdicts, 'verdict 映射在案（⛔ 落 error 巧合）').toContain("CREDENTIAL_FILE: 'denied'");
  });
});

describe('RT-21② ④：三挡点接线钉', () => {
  const td = read('extension/src/toolsDomain.ts');
  it('readProjectFile：最前挡（⛔ stat——大小也是信息）＋import 在案', () => {
    expect(td).toContain("import { credentialSegmentOf, throwCredentialRefused, isCredentialPath } from './credentialGuard';");
    expect(td).toContain('if (credSeg) throwCredentialRefused(rel, credSeg);');
    const seg = td.slice(td.indexOf('credentialSegmentOf(rel)'));
    expect(seg, '挡在 stat 前').toContain('throwCredentialRefused');
    expect(seg.indexOf('throwCredentialRefused')).toBeLessThan(seg.indexOf('vscode.workspace.fs.stat'));
  });
  it('searchProject：凭据档跳过（⛔ 读⛔ 计 scanned）＋description 写明', () => {
    expect(td).toContain('if (isCredentialPath(rel)) continue;');
    expect(td).toContain('凭据档〔.env/.npmrc/opencode.json/*.key/*.pem 族〕跳过不搜');
  });
  it('快照双挡：写前 ⛔ 留版（读旧版前挡）＋删前降级（该情形仍须确认）', () => {
    const sn = read('extension/src/snapshots.ts');
    expect(sn).toContain("import { isCredentialPath, credentialSegmentOf } from './credentialGuard';");
    expect(sn, '写前挡在 readFile 前').toContain("if (isCredentialPath(rel.join('/'))) { await vscode.workspace.fs.writeFile(target, bytes); return null; }");
    const wPos = sn.indexOf("if (isCredentialPath(rel.join('/'))");
    expect(wPos, '挡在读旧版前').toBeLessThan(sn.indexOf('await vscode.workspace.fs.readFile(target);', wPos));
    expect(sn, '删前降级句').toContain('是凭据档（段「${credSeg}」命中凭据名单）——回退网对它豁免');
  });
});
