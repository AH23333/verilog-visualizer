// studio/gen-nls-dev.mjs 行为钉——dev 语言包通道（vs/nls keymap）的合成器此前零自动化：
// 翻译表 × key 清单 → .nls-dev/vscode-nls-dev-zh.json 的命中/回落口径、三颗错误码、
// 两颗随行拷贝（keys/messages 进 .nls-dev ⛔ out/——build-fast 会清 out/，真机被吞过）。
// 全部打临时 fixture（--fork=<tmp>），⛔ 碰真基座。
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCRIPT = join(__dirname, '..', '..', 'studio', 'gen-nls-dev.mjs');

function makeFork(opts: { withPack?: boolean; withKeys?: boolean; packBody?: unknown; keysBody?: unknown } = {}) {
  const fork = mkdtempSync(join(tmpdir(), 'vv-nls-fork-'));
  const { withPack = true, withKeys = true, packBody, keysBody } = opts;
  if (withPack) {
    const dir = join(fork, 'extensions', 'ms-ceintl.vscode-language-pack-zh-hans', 'translations');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'main.i18n.json'), JSON.stringify(packBody ?? {
      contents: {
        'vs/editor': { 'key.a': '翻译甲', 'key.empty': '' },
        'vs/other': { 'key.b': '翻译乙' },
      },
    }), 'utf8');
  }
  if (withKeys) {
    const dir = join(fork, 'out-vscode');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'nls.keys.json'), JSON.stringify(keysBody ?? [
      ['vs/editor', ['key.a', 'key.empty', 'key.miss']],
      ['vs/absent', ['key.c']],
      ['vs/other', ['key.b']],
    ]), 'utf8');
    writeFileSync(join(dir, 'nls.messages.json'), JSON.stringify({ 'key.a': 'source a' }), 'utf8');
  }
  return fork;
}
function run(fork: string) {
  return spawnSync(process.execPath, [SCRIPT, `--fork=${fork}`], { encoding: 'utf8', timeout: 60000 });
}

describe('gen-nls-dev：keymap 合成口径', () => {
  it('开心路径：命中进表、空译文与缺模块/缺键算 miss 回落，两颗拷贝随行', () => {
    const fork = makeFork();
    try {
      const r = run(fork);
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout).toContain('命中 2 条');
      expect(r.stdout).toContain('无译文回落英文 3 条'); // key.empty 空串 + key.miss 表内缺席 + key.c 整模块缺席
      const out = join(fork, '.nls-dev', 'vscode-nls-dev-zh.json');
      expect(existsSync(out), '落点必须是 .nls-dev/（⛔ out/——增量重建会清）').toBe(true);
      expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual({ 'key.a': '翻译甲', 'key.b': '翻译乙' });
      // resolveNLSConfiguration 的缓存原料两颗随行拷贝，内容逐字
      expect(readFileSync(join(fork, '.nls-dev', 'nls.keys.json'), 'utf8'))
        .toBe(readFileSync(join(fork, 'out-vscode', 'nls.keys.json'), 'utf8'));
      expect(readFileSync(join(fork, '.nls-dev', 'nls.messages.json'), 'utf8'))
        .toBe(readFileSync(join(fork, 'out-vscode', 'nls.messages.json'), 'utf8'));
      // 反向自证：⛔ 往 out/ 里落（那颗目录会被 build-fast 清掉）
      expect(existsSync(join(fork, 'out-vscode', 'vscode-nls-dev-zh.json'))).toBe(false);
    } finally { rmSync(fork, { recursive: true, force: true }); }
  });

  it('缺语言包翻译表 → exit 2 并指路（装 zh-hans 进基座 extensions/）', () => {
    const fork = makeFork({ withPack: false });
    try {
      const r = run(fork);
      expect(r.status).toBe(2);
      expect(r.stderr).toContain('找不到语言包翻译表');
    } finally { rmSync(fork, { recursive: true, force: true }); }
  });

  it('缺内核 key 清单 → exit 3 并指路（先跑 bundle --nls）', () => {
    const fork = makeFork({ withKeys: false });
    try {
      const r = run(fork);
      expect(r.status).toBe(3);
      expect(r.stderr).toContain('找不到内核 NLS key 清单');
    } finally { rmSync(fork, { recursive: true, force: true }); }
  });

  it('翻译表缺 contents 字段 → exit 4 如实报（⛔ 静默产出空表冒充成功）', () => {
    const fork = makeFork({ packBody: { notContents: true } });
    try {
      const r = run(fork);
      expect(r.status).toBe(4);
      expect(r.stderr).toContain('缺 contents');
      expect(existsSync(join(fork, '.nls-dev', 'vscode-nls-dev-zh.json'))).toBe(false);
    } finally { rmSync(fork, { recursive: true, force: true }); }
  });
});
