# 30 · R494：fs.appendTextFile 写前 diff 卡面（R491 §7 遗 · #233）

> 2026-11-16 · 施工第十一刀＝R491 §7 留后续的同族第二颗写工具（wb-found/27 §7 那行
> 「fs.appendTextFile 留后续（同族第二颗写工具）」的清账刀）。两壳同臂，零新工具、零颗数闸变动。

---

## 0. 一句话

fs.appendTextFile 写前审批看 diff 落地：与 fs.writeTextFile（R491）同一颗惰性钩子形，
右档＝**合并预览**（盘上现文＋追加段）。cargo 426/426＋vitest 2763/2763＋tsc 0；
变异自证两轮红→绿；高负载假红两跑分诊（失败集跨跑不同＋超时主导＋单档复跑全绿）。

## 1. 语义与红线

- **合并预览**：append 的「new」不是实参原文，是 old+add（`appendSourceText`／
  `append_text_tool` 读旧→拼接→覆写的同款算式）——人看到的是「追完之后整颗档长什么样」，
  与实体落盘的那颗 merged 同一颗算式（预览只读 ⛔ 落笔）。
- **四态与 R491 同形**：正常／新档＝old+new 双串＋created 位；超帽（单侧
  WRITE_DIFF_CAP=200KB）＝capped 旗——追加面最常见＝往大档上追；非 UTF-8 旧档＝
  unreadable 旗（⛔ 拿 lossy/替换符形态冒充盘上旧文——那枪追加面本来也会被 UTF-8 闸拒）；
  坏路径（root_rel_of 拒）＝unavailable 旗。
- **目标不在＝created 预览**：父目录不在的 NOT_FOUND 拒留给实体那半（预览是建议性读，
  拒单归 handler——两壳同判：扩展 readFile 失败→created，桌面 NotFound→created）。
- **惰性**（扩展壳）：钮常在、内容点了才算——直接答的枪零读盘（R491 同款）。
- **⛔ facts**：diff 走事件体独立键（桌面）/vscode.diff 两拍流（扩展），facts＝纯函数
  实参折叠不动——approvalFacts.ts／approvalFactsFixtures 零改动。

## 2. 两壳臂

- **桌面**：`mcpserver.rs` `write_diff_preview` 扩 fs.appendTextFile 臂——门收两颗
  （`tool != "fs.writeTextFile" && tool != "fs.appendTextFile"` 才 None）；root_rel_of
  的名随 tool 走（⛔ 抄死）；new 按分支：append＝`format!("{old}{add}")` 合并、write＝
  实参原文。注释同步改口（旧「append 的 diff 预览留待后续刀」句清账）。
- **扩展**：`extension/src/toolsFs.ts` fs.appendTextFile 补 `diffPreview` 惰性钩子——
  readFile→fatal UTF-8 验（坏＝undefined）→`newText: oldText + content`。与 R491 的
  fs.writeTextFile 钩子同形，仅右档算式差一颗拼接。
- **不动面**：handler／appendSourceText／append_text_tool 实体零改动；approval.rs
  request 族零改动（diff 参 tool 无关）；桌面 webview 卡面（diffReview/approvalClient）
  零改动——载荷形状与 R491 全同，diffOf 守卫认形状不认工具。

## 3. 钉与账

- **cargo 新测** `append_diff_preview_rides_the_approval`（mcpserver.test.rs，R491 同款
  台架量闸）：①合并预览（old=旧文、new=旧文+追加段、created:false）②目标不在＝created
  预览（追加段整段进右档）③旧文超帽＝capped ④非 UTF-8＝unreadable ⑤坏路径＝
  unavailable ＋⑥预览 ⛔ 落笔（①那枪点头后 old.v 还是旧文）。
- **vitest 新行为格**（extensionHost.test.ts）：fs.appendTextFile 审批卡带「允许」＋
  「查看改动」；两拍流——vscode.diff 一枪、标题带目标名、左右两颗无标题档＝盘上现文→
  合并预览；第二拍点头＝真追加（既有内容一字不动、追加段接尾）。
- **零颗数闸变动**：无新工具（gates 82／注册表 60／写面 27／差分 60 全不动）；无 i18n
  新键（复用 R491 全套：查看改动／改动预览：{path}／非 UTF-8 说明句）；api:doc 零漂移
  （description/schema 未动，全量 vitest 内对账锁绿）；差分基线零重录（回包形状未动）。

## 4. 验证与自证

- 全量：**cargo 426/426＋vitest 2763/2763（30.13s）＋tsc 0**。均亲跑于还原态。
- 变异自证两轮红→绿：①桌面摘 `{old}` 合并（append 臂掉回实参原文）→cargo ①断言红
  （left: new="// tail\n" vs right: 合并串）→还原绿；②扩展摘 oldText 拼接（newText 掉回
  实参原文）→extensionHost 行为格红（openedContents 右档不合）→还原绿。
- **高负载假红分诊（两跑）**：全量 vitest 两跑分别 5 失败（i18n F3/snapshotSeams/
  twoShellReplyFaces/userTools×2）与 9 失败（compileWorker×2/contractReturns/i18n F3/
  lib×2/rustProd/userTools×2）——失败集跨跑不同＋`Test timed out in 5000ms` 主导
  （6/9）＋失败档单跑全绿（57/57＋53/53，1.45s——重载时同档 11-14s）＋末跑空载全绿
  2763/2763（30.13s）。同期 cargo 全量 317.15s（基线 45s）＝背景重载实锤。零真回归
  （R486/R489/R493 同款先例）。

## 5. 未动面（刀面收紧）

- 实体追加臂（appendSourceText／append_text_tool）零改动；oc 卡／AIPanel／
  DiffReviewCard／factsOf／approvalFacts.ts 不动（R491 §7 边界照旧）。
- #161/#181 在册 ⛔ 动；R486–R493 全部入账档 ⛔ 再动。
- 队列候命清空：§8 自修五步环三缺口（§8.4-1/§8.4-2/§8.4-3＋本延伸）全收口——下一刀
  等用户令（push／真机点验族）。
