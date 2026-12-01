/**
 * RT-21②（红队 2026-11-08 实证 `.env`/`opencode.json` 明文钥匙被 res.readProjectFile 读进回包）：
 * 凭据档判官——**名单正本＝`shared/credentialFiles.json`**（两壳同一张表：Rust 侧
 * `protocol.rs::is_credential_path` 运行时 `include_str!` 读它，本档是扩展壳镜像实现；
 * 夹具成对判在 tests/unit/credentialGuard.test.ts——两壳各红一头）。
 *
 * 判据（照表）：**档名＝路径最后一段**（⛔ 靠目录位置判——`.env/` 目录下的普通文件 ⛔ 连坐，
 * 而 `sub/.env`、`.vv/snapshots/N/.env` 的末段还是 `.env`＝任意深度与历史快照副本天然封死）；
 * 大小写不敏感（Windows 文件系统同口径）；全小写比较。**内容绝不外发**——命中只拒
 * （NOT_GRANTED＋「需要看请你自己在编辑器里打开」），⛔ 带内容字节进任何回包。
 */
import { ToolError } from './toolRegistry';

const EXACT = new Set(['.env', '.npmrc', '.git-credentials', 'opencode.json', 'opencode.jsonc', '.opencode.json']);
const PREFIXES = ['.env.', 'id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519'];
const SUFFIXES = ['.key', '.pem', '.p12', '.pfx'];

/** 档名判（路径最后一段、全小写比较）。命中＝该档名（拒单点名用），未中＝null。 */
export function credentialSegmentOf(rel: string): string | null {
  const seg = rel.split('/').pop() ?? '';
  const base = seg.toLowerCase();
  if (EXACT.has(base)) return seg;
  if (PREFIXES.some((p) => base.startsWith(p))) return seg;
  if (SUFFIXES.some((e) => base.endsWith(e))) return seg;
  return null;
}

/** 一颗相对名是不是凭据档（读面/搜索/快照三挡点共用这一颗——⛔ 各写一套）。 */
export function isCredentialPath(rel: string): boolean {
  return credentialSegmentOf(rel) !== null;
}

/** 拒读统一抛（code/hint 两壳同〔shared/credentialFiles.json 在案＋Rust 侧同款 CREDENTIAL_FILE〕
 *  ——handler 抛出走执行器统一 catch＝audit('error', message) 自带〔拒读留审计零接线〕；
 *  ⛔ 带内容字节）。 */
export function throwCredentialRefused(rel: string, seg: string): never {
  throw new ToolError('CREDENTIAL_FILE',
    `[API_CREDENTIAL_FILE]「${rel}」是凭据档（「${seg}」命中凭据名单）——内容不进 API 面`, '',
    '需要看请你自己在编辑器里打开（这颗是凭据档硬闸——不能用 grants 批；名单＝shared/credentialFiles.json 两壳同一张表）');
}
