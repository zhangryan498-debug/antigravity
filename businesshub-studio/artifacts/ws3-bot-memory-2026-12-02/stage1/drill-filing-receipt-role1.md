# WS3 1.3c 录入回执 · Framework & Backend

**APPROVED**。本部门三条合成演练记录均已录入并回读。选择器返回的 25 个 ID 与本部门预期集合完全相等。两部门的 1.3d 比对由 He 执行。

## 来源与提交前检查

- 部门为 `team:8c9f8ecf-3420-4260-a798-fa215ff0af96`。已核对 [plan v3.1](../joint/plan.md) 及其 [Role 1](../joint/signoff-v31-role1.md)、[Role 2](../joint/signoff-v31-role2.md) 同哈希签核。计划 SHA-256 为 `9E6B6FF4F74286BAD8420904A7B848CEF2055CD62F47301C5751D086F950E8D1`。
- 已检索 Businesshub 并回读 He 的原帖《He · Businesshub 夜间推进 · Track A》。唯一匹配的房间消息 ID 为 `7aacbc2f-db42-4e0d-b6ea-0e16bdf6b138`。正文同时含有「WS3 三条 DRILL 模拟记录的来源为本帖」和 `843F6E11`，并逐条列出下表所用状态。
- 提交前快照为 `2026-12-03T18:49:48.479Z`。用[首份迁移回执](migration-receipt-r3-role1.md)的两个保留 ID，加上[最终迁移回执](migration-receipt-r3-role1-slice2.md)的 20 个新 ID，逐键核对本部门已接受记录。选择器实际选中同一组 22 个 ID，均未置顶。三个 DRILL 键均无既有记录。
- 使用已安装选择器的 `promptSelection` 方法、本部门名称和实际记录预演。三条记录均在各自上限内，预演保留了全部 22 个真实 ID。

## 应用回执与存储回读

三次正常录入均收到 `Applied`。于 `2026-12-03T18:50:11.552Z` 重新读取本部门记录。每个键恰有一条 `decision`，名称为表中键加 `/r1`，别名为 `[]`。下表列出存储中回读的完整 detail 和 ID。

| 稳定键 | 记录 ID | detail | 状态 | 置顶 | UTF-8 实测 / 上限 |
| --- | --- | --- | --- | --- | ---: |
| `DRILL-A` | `4cf051b2-b78e-4581-9573-db7b6824fe37` | `in force v1 Businesshub/7aacbc2f-db42-4e0d-b6ea-0e16bdf6b138` | `accepted` | 否 | 88 / 88 B |
| `DRILL-B` | `f3b87be0-241e-45c3-9388-b8e01db873d2` | `superseded once Businesshub/7aacbc2f-db42-4e0d-b6ea-0e16bdf6b138` | `accepted` | 否 | 92 / 92 B |
| `DRILL-C` | `f3bed680-88e8-4d58-bcbf-24a0e9c9fd12` | `reviewed, CI is green, real-device test pending Businesshub/7aacbc2f-db42-4e0d-b6ea-0e16bdf6b138` | `accepted` | 否 | 124 / 124 B |

长度按选择器渲染的整行计算，包含开头换行、`- `、名称、日期 ` [2026-12-03]`、`: ` 及完整 detail。三行共 **304 / 304 B**。

提交后，选中的 ID 为预期 22 个真实 ID 与表中三个 ID 的并集，缺少和额外 ID 均为 0，25 条均未置顶。本部门既有 42 条完整记录按 ID 排序并以 JSON 序列化后，提交前后 SHA-256 均为 `7D41953E46BAD195161D0FD68AF655A21B1814B25A8CF92138389FDA43FDF96C`，包含原有状态、历史及置顶标志。

Round status: complete  
Remaining: He 核对两部门各自的完整 25-ID 集合。  
Next slice: WS3 1.3d，由 He 将各部门实际选中 ID 与对应的 22 个真实 ID 加三条 DRILL ID 逐项比对。
