// ============================================================================
// roles 段（目录层 `.verilogviz.json` 里的角色映射）的**判据层**（台账移交⑨）：
// 格式与随迁规则的唯一主人。两壳都从这里读——扩展壳 TS 直调，桌面壳（Rust）在
// `src-tauri/src/protocol.rs` 写逐字镜像；两壳由同一份 `shared/rolesLayerFixtures.json`
// 成对判（vitest 与 cargo 各吃一遍），⛔ 两壳各自维护一份规则。
//
// 形状：`{ "roles": { "<本层相对名>": "part"|"circuit" } }`；缺席＝缺省 part（⛔ 写段）。
// 纪律（桌面 roles_follow_rename/roles_forget 的原语义，本文件起是正本）：
//  ① 键只跟"文档自己"——目录改名/移动⛔ 动 roles（表随目录走、键是本层相对名，天然不失同步）；
//  ② 源侧摘键后段空＝**整段摘除**（⛔ 留 `"roles":{}`）；
//  ③ 表里没有这颗键＝整件事 no-op（⛔ 凭空添段）；
//  ④ 跨层搬入目的层＝真条目，目的层建段正当（目的层表缺席＝新建一张只含 roles 的表）。
// ============================================================================

export type RolesMap = Record<string, string>;

/** 层的 roles 段取 map：非对象形状（`7`/`"x"`/数组）＝**当段不在场**（坏段整段当没有，
 *  与桌面 `doc_role_of` 同判；修形状是 check_config 那格红的事，⛔ 在这里悄悄修）。 */
export function rolesMapOf(meta: Record<string, unknown> | null | undefined): RolesMap | undefined {
  const r = (meta as Record<string, unknown> | null | undefined)?.['roles'];
  if (!r || typeof r !== 'object' || Array.isArray(r)) return undefined;
  return r as RolesMap;
}

/** 同层跟键（fs.rename 同目录支）：源表对象**原地**改（baseFrom→baseTo）。
 *  段不在场／键缺席＝false（调用方⛔ 写表）；目的键已在＝覆盖（与桌面 insert 同语义）。 */
export function rolesRekey(meta: Record<string, unknown>, baseFrom: string, baseTo: string): boolean {
  const roles = rolesMapOf(meta);
  if (!roles || !(baseFrom in roles)) return false;
  const val = roles[baseFrom];
  delete roles[baseFrom];
  roles[baseTo] = val;
  meta['roles'] = roles;
  return true;
}

/** 摘键（fs.delete 面／跨层搬的源侧）：摘后段空＝整段摘除（纪律②）。
 *  段不在场／键缺席＝false（⛔ 写表，⛔ 凭空添段）。 */
export function rolesRemove(meta: Record<string, unknown>, base: string): boolean {
  const roles = rolesMapOf(meta);
  if (!roles || !(base in roles)) return false;
  delete roles[base];
  if (Object.keys(roles).length) meta['roles'] = roles;
  else delete meta['roles'];
  return true;
}

/** 添键（跨层搬的目的侧）：段缺席＝建段——真条目搬进是纪律④的正当建段。目的键已在＝覆盖。 */
export function rolesPut(meta: Record<string, unknown>, base: string, value: string): void {
  const roles = rolesMapOf(meta) ?? {};
  roles[base] = value;
  meta['roles'] = roles;
}

/** 跨层搬的调度（fs.move 跨目录支）：源摘键＋目的添键一回话。
 *  先查后动——源侧键缺席＝false 且**两颗对象都一颗不动**（桌面同序：load 完先验再写）。 */
export function rolesMoveAcross(
  fromMeta: Record<string, unknown>,
  toMeta: Record<string, unknown>,
  baseFrom: string,
  baseTo: string,
): boolean {
  const roles = rolesMapOf(fromMeta);
  if (!roles || !(baseFrom in roles)) return false;
  const val = roles[baseFrom];
  rolesRemove(fromMeta, baseFrom);
  rolesPut(toMeta, baseTo, val);
  return true;
}
