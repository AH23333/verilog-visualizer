// MCP 桥脚本的唯一同步步：正本＝仓库根 `mcp/mcp-server.cjs`（入库的那颗），
// `extension/mcp/mcp-server.cjs` 是**生成物**（.gitignore 里，⛔ 手改——下次构建就地盖掉，改在镜像上的那手会静默丢）。
// 为什么要两个地方都调它：`agentRuntime.ts` 取的是 extension/mcp 这一份，而 `pnpm app:vscode` / `ext:build`
// 此前⛔ 跑同步（只有 `ext:package` 经 sync-webview 才拷）⇒ 改了正本、开发态 F5 起的还是上一版那颗桥，
// 我量到的行为不是我刚写的那份（同族教训＝沙盒产物树没随 build 更新）。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SRC = path.resolve(__dirname, '..', 'mcp', 'mcp-server.cjs');
const DST_DIR = path.join(__dirname, 'mcp');
const DST = path.join(DST_DIR, 'mcp-server.cjs');

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/** 内容相同就不落盘（⛔ 每次构建都碰 mtime——那会让 esbuild/watch 与打包机把镜像当成"刚改过的文件"）。 */
function syncMcp() {
  const bytes = fs.readFileSync(SRC);
  if (fs.existsSync(DST) && sha(fs.readFileSync(DST)) === sha(bytes)) return { changed: false, file: DST };
  fs.mkdirSync(DST_DIR, { recursive: true });
  fs.writeFileSync(DST, bytes);
  return { changed: true, file: DST };
}

module.exports = { syncMcp, SRC, DST };

if (require.main === module) {
  const r = syncMcp();
  console.log(r.changed ? `已同步 mcp/mcp-server.cjs → ${r.file}` : `镜像已是最新（${r.file}）`);
}
