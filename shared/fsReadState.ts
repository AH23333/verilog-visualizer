// ============================================================================
// 「那份档到底在不在」＝一颗问题，一份主人（R434／#204）。
// 背景：两处工程档读者（`.vv/api.json`・`.vv/api.grants.json`）此前都写成 `catch ⇒ 当没那份档`。
// 那一折把两种完全不同的下落合成一颗：**查无此档**（用户没写收窄，默认账本来就该走）与
// **在场而读不动**（权限／被占用／它是颗目录——用户写了收窄，而它这轮静默失效）。
// 把后者读成前者＝安全默认被一次读失败抹掉，而屏幕上还说"没那份档"——与本仓 `gates::approval_required`
// 那颗"工程⛔ 能把要点头放宽成不用点头"是同一条方向律：**收窄只能因**明说的理由**失效，⛔ 因"我没读到"失效**。
// ⚠ 桌面镜像＝`src-tauri/src/gates.rs`（缺席判 `e.kind() == ErrorKind::NotFound`，事实串 `format!("{}：{e}", …)`）；
//   两壳同一问法由 `tests/unit/apiOverlay.test.ts` 那格（钉调用点）与 cargo 那几格（三态各一臂）分头钉着。
// ============================================================================

/** 只有"查无此档"算缺席；其余一律算**在场而读不动**（宁可多喊一响，⛔ 静默放宽）。
 *  `EntryNotFound` 是同一档下场的旧码名（`FileSystemError` 的两代词表都见过）＝两颗都认，认⛔ 准＝落到第三态。 */
export function isFileAbsent(e: unknown): boolean {
  const code = (e as { code?: unknown } | null | undefined)?.code;
  return code === 'FileNotFound' || code === 'EntryNotFound';
}

/** 第三态的**事实形**（哪颗档＋哪一发错）——⛔ 在这里造句：句子归界面层 `t()` 与 `sys.selfCheck` 的
 *  `findings`（#143「事实与句子分家」同一条纪律）。行尾归一交给调用方（`Uri.path` 本来就是正斜杠）。 */
export function readFailFact(e: unknown, path: string): string {
  return `${path}：${e instanceof Error ? e.message : String(e)}`;
}
