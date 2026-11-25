# 89 · R542 施工——sandboxLoad 吞错收口批：F9（loomy-found 卷三·P2）

> 施工第六十刀（wb-found 89 号档）· 2026-11-22。
> 轮令＝loomy-found 卷三 F9（P2·新案）：sandboxLoad.ts 20 处空 catch 吞错面
> （loomy 原数 14 处——R541·C7 z 序两处新添后现读 20 处）——载入路径属性/连线
> 还原失败全静默，真源字段（celltype/net/bits）丢失＝materialize/审计/表解断链的
> 「看着对其实丢」（R168 载入版病理），连线构造失败＝画布少线无因可查。
> 代码批一提交（`17aba04`，6 文件 +295/−32——LoadLoss 记账＋setTracked/
> applyMirrorTracked/lossMeta 三 helper＋onLoss 聚合回调＋三调用点分级接线＋
> i18n 键＋新册 8 案＋两旧锚随刀重钉）。
> 变异五刀全红全还原净。
> **loomy-found F9 销账（卷三案卷 P2 清零——余 F1/F2 待修、F5/F6/F8 小件）。**

---

## 0. 一页结论

| 问 | 答 |
|---|---|
| R542 修了什么？ | **F9（空 catch 吞错面·sandboxLoad 集中营）**：sandboxLoad.ts 的 20 处 `try { set(...) } catch {}`（Subcircuit 外壳行字段 angle/label/order/z 四处、通用路径 12 处 bits/net/label/celltype/propagation/size/angle/initial/order/z/noteUserSized/noteFontScale、migrateMirror prop 一处、applyMirror 两处、wire 链构造 catch 一处）把还原失败全静默。分诊裁决（loomy「⛔ 一杆子打」边界内）：**全部记账、调用方分级**——lib 层不判「哪些字段重要」（那个判断留给明细消费者），每处失败记一条 `LoadLoss`（kind cell/wire＋field＋id/type＋error），载入完成聚合交 `opts.onLoss`；无丢 ⛔ 回调（正常路径零噪音）；不传 onLoss＝零行为变化（渐进接线兼容臂）。调用方三级：**开档主路径**（大 effect sourceJson 装载）toast 一句「载入时 {n} 处未能还原（明细见控制台）」＋console.warn 明细（toast 在 effect 内直调有先例：位宽转换器 :1987 同款）；**undo/redo rebuild**（faithful 高频路径）⛔ toast（一步一弹＝刷屏）——console.warn（真丢数据 undo 本身就是症状）；**示例插入**（内置 JSON）console.warn 低噪。en.ts 对应键 `Failed to restore {n} item(s) while loading (details in console)` |
| 提交 | `17aba04`（代码批，6 文件 +295/−32：src/lib/sandboxLoad.ts〔LoadLoss/LoadCellsOptions.onLoss＋setTracked/applyMirrorTracked/lossMeta＋wire catch 记账＋尾部聚合回调〕＋src/components/SandboxCanvas.tsx〔三调用点分级接线＋import type LoadLoss〕＋src/i18n/en.ts〔键〕＋tests/unit/r542loadLoss.test.ts〔新 8 案〕＋tests/unit/canvasFaithfulGuards.test.ts〔C3 两锚随刀重钉——裸 try/set 旧形改 setTracked 新形〕＋tests/unit/r523p3Batch6.test.ts〔G10 load 侧锚随刀重钉〕） |
| 尺怎么落的？ | 新册 r542loadLoss.test.ts 8 案：行为五案——真源字段（celltype set 抛→onLoss 收恰一条 kind/field/id/type/error 齐）/多丢聚合（两颗器件各丢一字段＋一条 Wire 构造抛→三条含 kind wire）/正常零丢（onLoss 不调）/不传 onLoss 兼容臂（不抛）/Subcircuit 分支 label set 抛（field label、type Subcircuit——FakeGraph fallback 内部图假件）；静态锚三案——开档主路径块段内 match onLoss 箭头＋showToast 句、rebuildFromJson 块段内 match console.warn 接线、sandboxLoad 吞错旧形退役（lib 全文 not-match 裸 `try { *.set(*) } catch {}`＋not-match `/* skip broken link */`） |
| 变异验证？ | **五刀全红全还原净**：M1（setTracked catch `if (false)` 旁路 push→三行为案红——celltype/多丢/Subcircuit label）；M2（尾部聚合 `if (false && losses.length && opts.onLoss)`→三行为案红——回调不可达）；M3（wire catch `if (false)` 旁路 push→多丢案独红〔wire:link 断言〕）；M4（SandboxCanvas 开档接线摘 onLoss→开档静态锚独红）；M5（rebuild 接线摘 onLoss→rebuild 静态锚独红）——单刀单跑、还原后复绿 |
| 终验？ | vitest **278 册 3223/3223**（277 册 3215 基线 → +1 册 +8 案——**首跑 3 红**：canvasFaithfulGuards C3 两案＋r523p3Batch6 G10 一案＝旧锚钉裸 try/set 旧形，F9 改 setTracked 后锚失效——语义未变语法随刀翻新，两旧锚随刀重钉〔C12 夹具先例：夹具钉现行语义，语法变更是本批有意变更〕后绿）＋cargo **493/0/1**（85.73s，无 Rust 改动平基线）＋`pnpm build` 0（49.17s）＋ext build 0＋api:doc 0——五闸全绿 |

## 1. 落刀分面

| 条目 | 病理 | 修法 | 尺＋变异 |
|---|---|---|---|
| F9-器件字段 | Subcircuit 外壳 4 处＋通用路径 12 处 `catch {}` 静默——celltype/net/bits 丢失＝表解/审计断链「看着对其实丢」 | `setTracked(cell, field, v, c)`——失败记 `LoadLoss{kind:'cell', field, id, type, error}` | 行为三案；MUT M1 |
| F9-镜像 | migrateMirror prop 一处＋applyMirror 两处静默——镜像标记/落地丢 | migrateMirror 加 losses 参数＋`applyMirrorTracked` | （Subcircuit/通用案内含）；MUT M1 |
| F9-连线 | wire 链 `catch { /* skip broken link */ }` 静默——画布少线无因可查 | catch 记 `LoadLoss{kind:'wire', field:'link'}` | 多丢案 wire:link 断言；MUT M3 |
| F9-上报面 | 无聚合无回调——20 处失败各消失各的 | 尾部 `if (losses.length && opts.onLoss) opts.onLoss(losses)`（无丢 ⛔ 回调；不传＝零行为） | 零噪音案＋兼容臂案；MUT M2 |
| F9-接线 | 三个调用点（开档/rebuild/示例）不分级会刷屏或哑 | 开档 toast＋console、rebuild/示例 console.warn（高频 ⛔ toast） | 静态锚两案＋旧形退役案；MUT M4/M5 |

## 2. 设计权衡（本批特有）

- **全部记账、调用方分级**（loomy「⛔ 一杆子打」的裁决内化）：lib 层不判
  「哪些字段值得报」——field 名在明细里，分级留给消费者（toast/console/静默）。
  若 lib 层先过滤「重要字段」，下次新增字段又要修白名单——20 处 catch 的病根
  就是各写各的，记账也一样要一颗主人。
- **无丢 ⛔ 回调**：正常路径零噪音（「正常路径零噪音」同款纪律）——onLoss
  只在有损时响，调用方不需要判空数组。
- **undo/redo ⛔ toast**：faithful rebuild 一步 undo 一弹＝刷屏骚扰；真丢属性
  时 undo 本身就是可见症状，console.warn 够。
- **migrateMirror 改签名（加第三参）而非返回记账**：闭包直写 losses 数组——
  与 setTracked 同一颗账本，不并第二本。
- **两旧锚随刀重钉**（canvasFaithfulGuards C3 两案＋r523p3Batch6 G10 一案）：
  旧锚钉裸 `try { sub.set(...) } catch {}` 文本——F9 语法翻新后锚红。语义未变
  （还原仍走 cell.set），锚随刀重钉到 setTracked 新形（C12 夹具先例：钉现行
  语义，语法变更是有意变更）。重钉与 M1-M5 独立：新锚防「摘还原行」、r542
  行为案防「摘记账」——分工不重叠。

## 3. 残余与边界（诚实账）

- **loomy-found 卷三案卷**：F9 销（本批）；F1/F2（P1）仍待修（另一战线分诊
  在案，⛔ 盲改）；F5/F6/F8 小件在册。
- **cell.set 抛的真实频率未知**：joint/digitaljs 的 set 多数情况不抛（loomy
  原判「非必现」）——本批收的是**出现时的可见性**（一旦出现，用户看得见、
  控制台有明细），不是消灭失败本身。
- **i18n 闸**：toast 句有 en.ts 键（i18n.test.ts 全量闸在跑）。
- 后续队列：loomy-found F1/F2 分诊；R9 watchdog 处方（15 号档对账后仍有效，
  可作下一代码批）。

## 4. 读数

| 闸 | 读数 | 对基线 |
|---|---|---|
| cargo | **493/0/1** | 平（85.73s——无 Rust 改动） |
| vitest | **278 册 3223/3223** | 277 册 3215 基线 → **+1 册 +8 案**（两旧锚重钉＋3 红首跑收口） |
| web tsc（pnpm build） | 0 | 平（49.17s） |
| extension build | 0 | 平 |
| api:doc | 0 | 平 |
