/**
 * 开发入口那颗命令的形状尺（R260／#92）。
 * 病：`app:vscode` 把机器专属基座路径写死在官方命令里，而 README 写的是「换位置就改 `package.json` 里这一行」
 * ＝撞那条产品口径（任何"请用户自己动文件"都算缺陷）。修法＝基座位置交给一颗环境变量 `VV_STUDIO_HOME`，
 * **默认臂那颗串逐字不动**（他每天的 `pnpm app:vscode` 一行都不变）。
 * 四档下落都由 pnpm 自己那条进路量过（`.tmpbuild/r260/probe3/6.cjs`）：默认臂在→rc=0 且真叫起・覆盖臂带空格→rc=0・
 * 两种"基座不在"→rc=1。⚠ 别把提示句用 `|| echo` 接上去——那一形会把失败洗成 rc=0（量到的，见 ① 那颗禁字）。
 * @vitest-environment node
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const REPO = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const scripts = JSON.parse(read('package.json')).scripts as Record<string, string>;
const CMD = scripts['app:vscode'] ?? '';

/** 他每天跑的那半句＝HEAD 时代的整条命令尾段，逐字钉住（改了它＝扰正常使用）。 */
const DEFAULT_ARM = 'D:\\vv-studio\\vscode\\scripts\\code.bat "--extensionDevelopmentPath=%CD%\\extension" "--user-data-dir=D:\\vv-studio\\profile"';

describe('R260／#92：开发入口⛔ 再要求任何人改仓库里的文件・他那条默认命令逐字不变', () => {
  it('① 形状齐：有 if defined VV_STUDIO_HOME・覆盖臂从那颗变量派生出两颗路径・且⛔ 用 `||` 接尾巴（洗掉失败码）', () => {
    expect(CMD.length, 'app:vscode 读空＝脚本改名了，先改这里再谈射程').toBeGreaterThan(0);
    expect(CMD).toContain('if defined VV_STUDIO_HOME');
    expect(CMD, '覆盖臂要说得出基座在哪（vscode\\scripts\\code.bat）').toContain('"%VV_STUDIO_HOME%\\vscode\\scripts\\code.bat"');
    expect(CMD, 'profile 要与基座同级（从同一颗变量派生，⛔ 第二颗变量）').toContain('"--user-data-dir=%VV_STUDIO_HOME%\\profile"');
    expect(CMD, '`|| echo` 那一形量过：默认臂找不到档时整条 rc 被洗成 0＝假绿').not.toMatch(/\)\s*\|\|/);
  });

  it('② 不扰正常使用：没设那颗变量时走的默认臂，逐字等于这条命令历史上的那半句', () => {
    expect(CMD, '默认臂动了＝用户每天的 `pnpm app:vscode` 换了行为，要改口径而不是改这里').toContain(DEFAULT_ARM);
    expect(CMD, '两条腿仍要是官方命令（pnpm build ＋ 编扩展）').toMatch(/^pnpm build && pnpm -C extension build && if defined/);
  });

  it('③ 门面两句都要点名那颗变量，且⛔ 再说"改 package.json"', () => {
    for (const rel of ['README.md', 'docs/DEVELOPMENT.md']) {
      const text = read(rel);
      const hits = text.match(/VV_STUDIO_HOME/g) ?? [];
      expect(hits.length, `${rel} 里那颗变量出现 ${hits.length} 次＝要么没写进去，要么写了多处该并成一句`).toBeGreaterThanOrEqual(1);
      expect(text, `${rel} 还在教用户改仓库里的文件（#92 那颗病本体）`).not.toMatch(/换位置就改\s*`?package\.json`?/);
    }
  });

  it('④ 那颗变量是本仓既有的一族（VV_ 前缀），⛔ 新开第三种命名', () => {
    // R344（用户硬尺②）：扩展侧 agent 运行时那半已整颗摘除——这族约定的主人只剩桌面 `agent.rs`（扩展侧 env 键已无消费点）。
    const family = read('src-tauri/src/agent.rs');
    for (const key of ['VV_AIDER_BIN', 'VV_CLAUDE_BIN']) expect(family, `既有约定里少了 ${key}＝这族改了名，本尺要跟着改`).toContain(key);
    expect(CMD).toMatch(/VV_[A-Z_]+/);
  });
});
