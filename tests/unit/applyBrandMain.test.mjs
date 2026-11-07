// studio/apply-brand.mjs 的 main() 端到端钉——studioBrand.test.mjs 判的是纯函数，
// 这一份判**真落盘**的那半：product.json 按基座原排版合并写回、内置扩展树真拷进基座、
// 旧 dst 先清（残留文件⛔ 混进新装）、错误码 2/3/4 各指各路。
// 全部打临时 fixture fork（mkdtemp，路径无空格），⛔ 碰真基座。
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(HERE, '../../studio/apply-brand.mjs');
const REPO = path.resolve(HERE, '../..');

// 与脚本同一份现实：扩展 bundle 与 webview 产物此刻齐不齐（缺 ⇒ 脚本该 exit 3，齐 ⇒ exit 0）。
const BUNDLE = ['extension/package.json', 'extension/dist/extension.cjs', 'extension/media/icon.svg',
  'extension/grammars/verilog.tmLanguage.json', 'extension/schemas/vv-bind.schema.json',
  'extension/package.nls.json', 'extension/package.nls.zh-cn.json'];
const ARTIFACTS_READY = BUNDLE.every((f) => existsSync(path.join(REPO, f)))
  && (existsSync(path.join(REPO, 'dist', 'index.html')) || existsSync(path.join(REPO, 'extension', 'webview', 'index.html')));

const BASE_TEXT = '{\n\t"nameShort": "Code - OSS",\n\t"applicationName": "code-oss",\n\t"dataFolderName": ".vscode-oss",\n\t"urlProtocol": "code-oss",\n\t"baseOnlyKeep": "stay"\n}\n';

function makeFork({ withProduct = true } = {}) {
  const fork = mkdtempSync(path.join(tmpdir(), 'vv-brand-fork-'));
  if (withProduct) writeFileSync(path.join(fork, 'product.json'), BASE_TEXT, 'utf8');
  return fork;
}
function run(fork) {
  return spawnSync(process.execPath, [SCRIPT, `--fork=${fork}`], { encoding: 'utf8', timeout: 120000 });
}

describe('apply-brand main()：真落盘那半（临时 fixture fork）', () => {
  it('基座路径含空格 → exit 4 且三秒内说清「换无空格位置」（⛔ 让人等一次长安装再失败）', () => {
    const r = run('D:/has space/vscode');
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('空格');
    expect(r.stderr).toContain('无空格');
  });

  it('基座里没有 product.json → exit 2 指路（clone 或 --fork）', () => {
    const fork = makeFork({ withProduct: false });
    try {
      const r = run(fork);
      expect(r.status).toBe(2);
      expect(r.stderr).toContain('找不到基座 product.json');
    } finally { rmSync(fork, { recursive: true, force: true }); }
  });

  it(`product.json 合并写回：我们声明的键落位、基座独有键一颗不丢、缩进还是基座的制表符（bundle 此刻${ARTIFACTS_READY ? '齐' : '缺'}）`, () => {
    const fork = makeFork();
    try {
      const r = run(fork);
      // 产物齐＝0（装树），缺＝3（报缺产物）——两路都必须已经把 product.json 写好（合并在校验前）
      expect([0, 3]).toContain(r.status);
      const text = readFileSync(path.join(fork, 'product.json'), 'utf8');
      const merged = JSON.parse(text);
      const overrides = JSON.parse(readFileSync(path.join(REPO, 'studio', 'product.overrides.json'), 'utf8'));
      expect(merged.nameShort).toBe(overrides.nameShort);           // 覆盖落位
      expect(merged.applicationName).toBe(overrides.applicationName);
      expect(merged.baseOnlyKeep).toBe('stay');                      // 基座独有键一颗不丢
      expect('_comment' in merged).toBe(false);                      // 注释⛔ 进产物
      expect(text).toContain('\t"nameShort"');                       // 缩进跟着基座走（⛔ 我们 2 空格盖全场）
      expect(text.endsWith('\n')).toBe(true);                        // 行尾跟着原文走
      expect(text.split('\n').length).toBeGreaterThanOrEqual(BASE_TEXT.split('\n').length); // 只增不整档重排的粗尺
      if (!ARTIFACTS_READY) {
        expect(r.status).toBe(3);
        expect(r.stderr).toContain('缺这些产物');
        expect(r.stderr).toContain('pnpm build');                    // 报缺必须指路
      }
    } finally { rmSync(fork, { recursive: true, force: true }); }
  });

  it.runIf(ARTIFACTS_READY)('产物齐 ⇒ exit 0：内置扩展树真拷进基座、旧 dst 残留被清、webview 取 dist 优先', () => {
    const fork = makeFork();
    try {
      // 埋一颗旧残留：幂等重装时⛔ 混进新装
      const staleDir = path.join(fork, 'extensions', 'verilog-visualizer');
      mkdirSync(staleDir, { recursive: true });
      writeFileSync(path.join(staleDir, 'stale-leftover.txt'), 'old', 'utf8');
      const r = run(fork);
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout).toContain('内置扩展已装到');
      // 拷过去的必需品一颗不缺（与 builtinExtFiles 的 need 清单同族，但这份判的是**真落盘**）
      for (const f of ['package.json', path.join('dist', 'extension.cjs'), path.join('media', 'icon.svg'),
        'package.nls.json', 'package.nls.zh-cn.json']) {
        expect(existsSync(path.join(staleDir, f)), `缺拷 ${f}`).toBe(true);
      }
      expect(readdirSync(path.join(staleDir, 'grammars'))).toContain('verilog.tmLanguage.json');
      expect(readdirSync(path.join(staleDir, 'schemas')).length).toBeGreaterThan(0);
      expect(existsSync(path.join(staleDir, 'webview', 'index.html'))).toBe(true);
      expect(existsSync(path.join(staleDir, 'stale-leftover.txt')), '旧 dst 残留必须被清').toBe(false);
      // webview 来源钉：dist 存在时必须取自 dist（stdout 自己报来源，钉那句）
      if (existsSync(path.join(REPO, 'dist', 'index.html'))) expect(r.stdout).toContain('webview 取自');
    } finally { rmSync(fork, { recursive: true, force: true }); }
  });
});
