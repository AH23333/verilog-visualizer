# 80 · R533 施工——NDJSON 纪律批：R3-R4（zcode-found 15 号档乙组批一）

> 施工第五十一刀（wb-found 80 号档）· 2026-11-22。
> 轮令＝zcode-found 15 号档乙组「NDJSON 纪律批」两颗（R3 stdout 非 UTF-8/读错＝整轮静默截断／
> R4 超长单行无帧帽、BOM 无对齐——agent.rs 同一段读循环，天然同批）。
> 代码批一提交（`7b7f1e6`，3 文件 +221/−6），变异四刀全红全还原净。
> **15 号档乙组销账两颗——开放 10→8（R5-R8/R11-R13/R15 在册）**。

---

## 0. 一页结论

| 问 | 答 |
|---|---|
| R533 修了什么？ | **R3**（读循环退役 `reader.lines()` 的 `Err(_) => break`——一个坏字节跳出读循环、管道 drop 反噬 EPIPE、退出码 0 还折「成功 done」；新 `read_ndjson_line`〔fill_buf 按块扫 `\n`〕＋`String::from_utf8_lossy`——坏字节折 U+FFFD 续读、坏字节前正文无损；真 I/O 错仍 break＝管道真断归 close 兜底取真 status 报，⛔ 静默折成功；EOF 半行也交一行＝旧 `lines()` 最后行行为保持）＋**R4**（`MAX_AGENT_LINE`＝1MB〔与 mcpserver::MAX_LINE 同纪律〕：帧帽在**累计时**生效——fill_buf 按块累计，过帽即转丢弃模式只记账不存字节，峰值内存恒 ≤ 帽＋读缓冲；过帽行说破丢弃、后续帧照读〔mcpserver「连接照活」同款语义〕；行首 BOM〔U+FEFF〕剥——旧形 BOM 行解析失败折 text 上屏冒充回答；`\r\n` 都剥）＋**顺手修两测试债**（r527lifecycleBatch X11 跨午夜假红——「日档」住在档名〔apiAudit `trace-${auditDay()}.jsonl`＝本地日〕而行的 ts 是 UTC ISO，00:00-08:00 GMT+8 窗内旧断言拿本地日 includes UTC 串必红，改钉档名；r458P1 N4 窗 2600→4200 随刀调窗——读循环加三臂后 `handle.join()` 出旧窗，M12 segOf 同例，钉的序不变） |
| 提交 | `7b7f1e6`（代码批，3 文件 +221/−6：src-tauri/src/agent.rs〔`MAX_AGENT_LINE` 常量＋`ReadLineOutcome` 三态枚举＋`read_ndjson_line`/`finish_line` 两助手＋读循环改造＋cargo 四案〕＋tests/unit/r458P1.test.ts〔N4 窗调〕＋tests/unit/r527lifecycleBatch.test.ts〔X11 时区日界修〕） |
| 尺怎么落的？ | cargo 四案（r3 坏字节 lossy 四读序——坏字节行/续读行/EOF 半行/Eof；r4 帧帽——恰 16B 帽上放行·30B 过帽丢弃账＝整行字节数·后续短行照读·`Chunky` 8 字节分块腿专测「行内无 `\n` 的 chunk」那条臂；r4 BOM 剥＋空行交空串；wiring 源码钉五钉——旧形 `for line in reader.lines()` 负钉＋`read_ndjson_line(&mut reader, MAX_AGENT_LINE)` 接线钉＋1MB 常量钉＋OverCap 臂钉＋lossy 正钉）；TS 侧零新案（X11 改口不增案、N4 只调窗） |
| 变异验证？ | **四刀全红全还原净**：M1（lossy→严格 `unwrap_or_default`——坏字节行折空串）→r3 案红；M2（摘两处 `else if … > cap` 过帽判定）→r4 帧帽案红；M3（摘 BOM 剥）→BOM 案红；M4（生产接线 `MAX_AGENT_LINE`→`usize::MAX` 旁路）→wiring 钉红——单刀单跑、还原后复绿（四案重跑全绿） |
| 终验？ | cargo **479/0/1**（R532 基线 475/0/1 → **+4 案**）＋vitest **275 册 3181/3181**（案数平）＋`pnpm build` 0（57.20s）＋ext build 0＋api:doc 0——五闸全绿 |

## 1. 落刀分面

| 条目 | 病理 | 修法 | 尺＋变异 |
|---|---|---|---|
| R3 | agent.rs 读循环 `reader.lines()` 的 `Err(_) => break`：stdout 一个坏字节（非 UTF-8/读错）跳出读循环，管道 drop 反噬 EPIPE，退出码 0 还折「成功 done」——stdout 主干是 A40（stderr）的同族，丢的是整轮正文 | 字节读＋lossy：`read_ndjson_line`（fill_buf 按块扫 `\n`）→ `finish_line` 里 `String::from_utf8_lossy`——坏字节折 U+FFFD 续读、前文无损；真 I/O 错仍 break（管道真断），close 兜底取真 status 报（R456 终态只发一次的底不动）；EOF 半行交一行 | cargo r3 案（四读序）；MUT M1 |
| R4 | 无行帽（几十 MB assistant 帧整串进内存）；BOM 行解析失败折 text 上屏冒充回答——对照 mcpserver MAX_LINE 1MB＋RT-13 纪律，同一条 NDJSON 纪律本臂零提供 | `MAX_AGENT_LINE`＝1MB：帧帽**累计时**生效（fill_buf 按块累计，`out.len()+chunk > cap` 即转 over_mode 只记账不存字节）——峰值内存恒 ≤ 帽＋读缓冲；`OverCap(dropped)` 带 discarded 字节账，emit error 说破（「该行 {dropped}B 超过 1MB 帽已丢弃，后续帧照读」）后续帧照读；`finish_line` 剥行首 U+FEFF＋`\r` 尾 | cargo r4 两案（帧帽＋BOM）；MUT M2/M3 |
| 顺手修① | r527lifecycleBatch X11「落在今天的日档」断言：`raw.includes(auditDay())`——`auditDay()`＝本地日、行 `ts`＝UTC ISO（apiAudit:177），00:00-08:00（GMT+8）窗内本地日≠UTC 串里的日期，跨午夜跑套件必红（单跑也红＝非 flake，预存时区日界假红，与本批无关） | 「日档」住在档名（`trace-${auditDay()}.jsonl`＝本地日）：断言改钉档名 `keys[0]).toContain(\`trace-${await auditDay()}.jsonl\`)`，raw 侧只保「落的就是缓冲里那颗 res.ping」 | 该案自证（改后绿）；无 MUT |
| 顺手修② | r458P1 N4 窗口钉：`a.slice(i, i + 2600)` 捞 `handle.join()`——读循环加 NDJSON 三臂后 `handle.join()` 出窗 | 窗 2600→4200 随刀调（M12 segOf 窗 4200→5200 同例）：钉的序（err_thread 先于 stdout 循环、join 而非串行读）不变 | 该案自证；无 MUT |

## 2. 设计权衡（本批特有）

- **帧帽在累计时生效而非行成后**：`read_until` 整行读进再判帽＝几十 MB 帧照样进内存
  （帽形同虚设）；fill_buf 按块累计、过帽即转丢弃模式只记账——峰值内存恒 ≤ 帽＋读缓冲，
  几十 MB 帧也只花一个 chunk 的账。`Chunky` 分块夹具专测「行内无 `\n` 的 chunk」那条臂。
- **过帽丢一行不丢一轮**：mcpserver「连接照活」同款语义——帧过帽 emit error 说破
  （带丢弃字节账）后 `continue`，后续帧照读；整轮截断才是要修的病（R3 的旧脸）。
- **lossy 而非弃行**：坏字节折 U+FFFD、坏字节前的正文无损——NDJSON 帧里正文比仪式重要；
  真 I/O 错（管道真断）仍 break，归 close 兜底取真 status 报——R456「终态只发一次」
  的底不动。
- **EOF 半行也交一行**：旧 `lines()` 对无 `\n` 收尾的最后行照样产出——行为保持，
  翻译层（`translate_stream_line`）对半行 JSON 的容忍口径照旧兜住。
- **两测试债顺手修的定性**：X11 是**预存假红**（时区日界——单跑也红、与本批改动无关，
  00:00-08:00 GMT+8 窗必红；修法＝断言改钉档名这个「日档」的真身）；N4 是**随刀调窗**
  （窗式源码钉在代码合法增长后随刀调，M12 先例，钉的序不变）——两案都不是为本批
  护航改口，先诊断后落刀。
- **同一段读循环两颗同批**：R3/R4 都住 agent.rs claude/aider 臂读循环——一把刀两面
  （lossy 续读＋帧帽丢弃），拆两批反而要动同一段两次。

## 3. 残余与边界（诚实账）

- **15 号档乙组余 8**：R5（CURRENT/LAST_CLAUDE_SESSION 进程级单槽）/R6（prompt 无长度帽
  →Windows argv 32K spawn 失败）/R7（翻译表三处保真角＋临时档不回收）/R8（现场块围栏
  无逃逸）＋R11/R12（agent_oc 竞态/吞错）＋R13/R15（sidecar 翻译完备性/roles 缓涨）——
  R5+R6「生命周期批」候选。
- **UTF-16 stdout 不救**：`from_utf8_lossy` 对 UTF-16 流折 mojibake 不 crash——claude/aider
  CLI 是 UTF-8 输出，UTF-16 非真实面（audit 未列，不预修）。
- **R2/R23 真机一发双证挂起**（承 56-79 号档）：本机无 claude/opencode CLI——文档级闭合
  在案（AGENT_PRODUCT_GAP 注记）。
- 本批零契约漂移（不动 vv-api.defaults.json/schema/工具描述）；api:doc 闸零漂移。

## 4. 读数

| 闸 | 读数 | 对基线 |
|---|---|---|
| cargo | **479/0/1** | R532 基线 475/0/1 → **+4 案**（agent.rs 四案） |
| vitest | **275 册 3181/3181** | 平（X11 改口不增案、N4 只调窗；首轮 2 假红均已诊断＋修复后两轮全绿） |
| web tsc（pnpm build） | 0 | 平（build 57.20s） |
| extension build | 0 | 平 |
| api:doc | 0（1 passed） | 平 |
