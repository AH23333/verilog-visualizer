/**
 * UI-81：凭据/敏感文件的唯一判据。
 *
 * 显式附件曾有一套过滤，而自动上下文（焦点选区、工程树）各自另走一条——
 * 打开 `.env`/私钥并选中内容就能绕过附件闸。此处收成一颗纯函数，两个采集面共用。
 */

import credentialFiles from '../../shared/credentialFiles.json';

/** 共享名册（Rust/扩展同吃）＋附件面历史补充；两处并集，避免一边放行。 */
const CREDENTIAL_NAMES = new Set([
  ...credentialFiles.exact,
  '.envrc', '.pypirc', '.netrc', '.gitconfig',
  'credentials', 'credentials.json', 'application_default_credentials.json',
  'api.json', 'api.grants.json', 'auth.json', 'token.json', 'service-account.json',
  'secrets.json', '.secrets',
]);

const CREDENTIAL_PREFIXES = [...credentialFiles.prefixes, '.env.'];
const CREDENTIAL_EXTENSIONS = [...credentialFiles.suffixes, '.jks', '.keystore'];

/** 工程根相对路径（或裸文件名）是否属于凭据/密钥档。大小写不敏感。 */
export function isCredentialPath(raw: string): boolean {
  const path = raw.replace(/\\/g, '/').replace(/^\.\//, '');
  const base = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  if (!base) return false;
  if (CREDENTIAL_NAMES.has(base)) return true;
  if (CREDENTIAL_PREFIXES.some((prefix) => base.startsWith(prefix))) return true;
  return CREDENTIAL_EXTENSIONS.some((ext) => base.endsWith(ext));
}
