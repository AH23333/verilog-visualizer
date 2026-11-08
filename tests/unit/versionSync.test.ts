/**
 * 发布线·版本号同步尺：桌面壳三处版本号（根 package.json／src-tauri/Cargo.toml [package]／
 * src-tauri/tauri.conf.json）必须逐字一致——安装器版本号、窗口标题/`--version`、npm 元数据
 * 各念一处，手改漂移＝用户报的版本与发版物对不上。扩展壳走独立版本线（VS Code 市场语义），
 * 只钉 semver 形状，⛔ 与桌面壳拉齐（两边发版节奏本来就不同）。
 *
 * 笔＝`scripts/bump-version.mjs`（`pnpm version:bump`）；本档＝尺。改了版本文件形状＝两头一起改。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z][0-9A-Za-z.-]*)?$/;

const read = (rel: string): string => {
  const abs = join(REPO, rel);
  expect(existsSync(abs), `版本射程的文件缺席：${rel}`).toBe(true);
  return readFileSync(abs, 'utf8');
};

/** 与 bump-version.mjs 同规则的抽取：JSON 档取第一颗 version；Cargo.toml 只取 [package] 段内那颗。 */
function jsonVersion(src: string, label: string): string {
  const m = src.match(/"version":\s*"([^"]+)"/);
  expect(m, `${label} 里没有 version 字段`).toBeTruthy();
  return m![1];
}
function cargoPackageVersion(src: string): string {
  const start = src.search(/^\[package\]\s*$/m);
  expect(start, 'Cargo.toml 缺 [package] 段').toBeGreaterThanOrEqual(0);
  const rest = src.slice(start);
  const endMatch = rest.slice(10).search(/^\[/m);
  const section = endMatch < 0 ? rest : rest.slice(0, 10 + endMatch);
  const vm = section.match(/^version\s*=\s*"([^"]+)"/m);
  expect(vm, 'Cargo.toml [package] 段里没有 version 行').toBeTruthy();
  return vm![1];
}

describe('版本号同步（发布线）', () => {
  it('① 桌面壳三处版本逐字一致且为 semver', () => {
    const root = jsonVersion(read('package.json'), '根 package.json');
    const conf = jsonVersion(read('src-tauri/tauri.conf.json'), 'tauri.conf.json');
    const cargo = cargoPackageVersion(read('src-tauri/Cargo.toml'));
    expect(SEMVER.test(root), `根 package.json 版本 "${root}" 不是 semver`).toBe(true);
    expect({ conf, cargo }, `三处漂移：根=${root}／tauri.conf=${conf}／Cargo=${cargo}——用 pnpm version:bump 一处改`).toEqual({ conf: root, cargo: root });
  });

  it('② 扩展壳版本独立成线但必须是 semver（市场按这颗排序）', () => {
    const ext = jsonVersion(read('extension/package.json'), 'extension/package.json');
    expect(SEMVER.test(ext), `extension/package.json 版本 "${ext}" 不是 semver`).toBe(true);
  });

  it('③ 那支笔在册：version:bump 指向 scripts/bump-version.mjs 且文件在场', () => {
    const scripts = JSON.parse(read('package.json')).scripts ?? {};
    expect(scripts['version:bump'], 'package.json 缺 version:bump 脚本').toBe('node scripts/bump-version.mjs');
    expect(existsSync(join(REPO, 'scripts', 'bump-version.mjs')), 'scripts/bump-version.mjs 不在场').toBe(true);
  });

  it('④ 反向自证：同一套抽取规则对坏夹具必须报漂移（恒真断言＝尺聋）', () => {
    const fakeCargo = '[package]\nname = "x"\nversion = "1.2.3"\n\n[dependencies]\nfoo = "9.9.9"\n';
    expect(cargoPackageVersion(fakeCargo), '依赖段那颗 9.9.9 被错当包版本＝抽取越过段界').toBe('1.2.3');
    expect(cargoPackageVersion(fakeCargo) === '9.9.9', '负向夹具没咬住＝这颗尺恒真').toBe(false);
    const bad = { a: jsonVersion('{"version":"1.0.0"}', 'a'), b: jsonVersion('{"version":"1.0.1"}', 'b') };
    expect(bad.a === bad.b, '不一致的两颗被读成一致＝比较恒真').toBe(false);
  });

  it('⑤ semver 词表本身有牙：缺段／四段／字母段都拒', () => {
    for (const v of ['1.0', '1.2.3.4', 'x.y.z', '1.2.3 ', ' 1.2.3', 'v1.2.3']) {
      expect(SEMVER.test(v), `semver 尺放行了 "${v}"`).toBe(false);
    }
    for (const v of ['0.0.1', '1.2.3', '2.0.0-rc.1']) {
      expect(SEMVER.test(v), `semver 尺拒了合法值 "${v}"`).toBe(true);
    }
  });
});
