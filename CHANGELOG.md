# 更新日志

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 格式，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [v1.9.2-r1] — 2026-12-19

发布 v1.9.2 版本，并将 Release 生命周期收敛为自动维护。

### 变更

- **版本号提升**：`PKG_VERSION` 升至 1.9.2、`PKG_RELEASE` 重置为 1；Rust crate 版本同步为 1.9.2，LuCI 视图缓存戳更新为 `netmode_v1_9_2_r1`。
- **Release 自动清理**：`release.yml` 在发布成功后自动删除历史 Release 及其 tag，仓库仅保留最新版本；tag 推送与手动触发均生效。
- **文档同步**：README 更新当前版本、Release 清理策略与目录树中的缓存戳文件名。
- **行尾修正**：`tools/sync_view_stamp.py` 显式以 LF 写入 menu.d，避免 Windows 本地运行时产生 CRLF 破坏仓库行尾约定。

## [v1.9.1-r8] — 2026-12-19

优化页面内 6 组动态 SVG 图标的造型、动效节奏与渲染性能。

### 优化

- **图标造型精修**：重绘 WAN 网口/光猫（RJ45 端口、引脚与指示灯）、5G 蜂窝塔（三层辐射波与信标）、多出口调度拓扑（网关、双向下行节点）与智能路由节点，统一圆角线帽、弱化辅助层、修正底部支脚与节点重叠。
- **动效更自然**：辐射波以天线底部为原点缩放并保持描边线宽（`vector-effect:non-scaling-stroke`），不再整体偏移；脉冲信标加入轻微缩放；虚线流动周期与 `stroke-dasharray` 精确对齐，消除循环跳帧。
- **状态节奏**：待切换状态下降速呼吸，失败/离线/空闲状态保持冻结；图标容器补充细描边、内高光与轻微投影，暗色/浅色主题下层次更清晰。
- **后台自动暂停**：标签页不可见时通过 `visibilitychange` 添加 `is-motion-paused` 暂停 SVG 动画，避免后台持续消耗路由器前端 CPU；返回前台自动恢复。
- **版本缓存戳**：菜单入口更新为 `h5000m/netmode_v1_9_1_r8`，强制客户端刷新新图标与样式。

## [v1.9.1-r7] — 2026-12-19

重构「绑定物理接口」选择器，使用 PC 与移动端一致的触摸友好自定义下拉菜单。

### 优化

- **自定义下拉菜单**：以 `.h5net-select` 触发按钮 + 弹出菜单替换原生 `<select>`，彻底移除移动端/深色主题下原生控件样式异常。触发器显示当前绑定接口（等宽字体）与旋转箭头，展开后高亮当前项并带勾选标记。
- **占用项与待保存状态即时联动**：已被另一出口绑定的接口在菜单中置灰并标注「5G 已占用 / WAN 已占用」且不可点选；当前选择与待保存映射实时更新，无需等待后端响应。
- **交互与可访问性**：支持点击外部遮罩关闭、`Escape` 关闭并回焦触发器、`ArrowUp/ArrowDown/Home/End` 在启用项间移动，`aria-haspopup/listbox/expanded/selected` 完整标注；菜单打开时提升卡片层级并抑制轮询重绘导致的意外收起。
- **触摸友好**：移动端/粗指针设备触发器高度 44px、选项高度 46px，菜单宽度自适应且不溢出视口；PC 保持紧凑 40px 高度。
- **版本缓存戳**：菜单入口更新为 `h5000m/netmode_v1_9_1_r7`，强制客户端刷新新前端与语言包。

## [v1.9.1-r6] — 2026-12-19

优化策略配置面板的输入框与开关样式，修复移动端主题样式冲突。

### 修复

- **开关外观异常**：配置项开关复用 `.h5net-switch` 与既有状态卡片类冲突导致外层出现白色卡片/阴影；改名为 `.h5net-cfg-switch`，显式清除 Aurora 主题给 `checkbox` 注入的 `:before`/`:after` 伪元素，统一为 46×26 紧凑圆角开关并扩大点击热区。
- **输入框宽度被主题撑大**：数值输入框在实机移动端被 Aurora 的 `input[type=text]` 宽度规则覆盖（约 210px）并挤压标签换行；现提高选择器优先级并锁定 92px（移动端 96px）宽度、固定高度与内边距，采用统一圆角、聚焦描边和禁用态。
- **移动端表单一排更紧凑**：配置行改为 `minmax(0,1fr) auto` 网格布局，标签与提示可正常换行，单位不换行且与输入框垂直居中；暗黑模式补充开关轨道颜色变量。
- **版本缓存戳**：菜单入口更新为 `h5000m/netmode_v1_9_1_r6`，强制客户端刷新新样式。

## [v1.9.1-r5] — 2026-12-19

新增 LuCI 响应式策略配置面板，并在后端补齐可校验、可批量提交的运行时配置读写接口。

### 新增

- **响应式配置弹窗**：底部操作区新增「配置」按钮，集中编辑守护与健康探测、双栈策略、切换时序、连通性判定共 15 项常用设置，支持范围/整数/跨字段（`probe_ok <= probe_attempts`）校验与错误提示。
- **PC 右侧抽屉 / 移动端底部面板**：桌面端为右贴边全高抽屉（宽 `min(460px, 100vw)`），`≤820px` 自动切为底部弹出面板（全宽、顶部圆角、最大高度 `88vh`）；两端共用同一套状态、校验与保存逻辑。
- **防误触关闭与未保存保护**：遮罩层与面板外部点击不会关闭；仅头部关闭按钮和底部「关闭」按钮可退出。存在未保存修改时弹出二次确认（继续编辑 / 放弃更改并关闭），确认框遮罩同样不可点击关闭；保存中禁用输入与关闭，保存成功后保持面板打开并提示「配置已保存并生效」，需显式关闭。
- **配置读写 RPC**：新增 `get-settings` / `set-settings key=value ...`，校验全部参数后再单批提交 UCI（校验失败不产生部分写入），`watcher` 变化时自动重载 procd 服务。

### 修复

- **配置面板保存状态同步**：修复 `syncConfigControls` 中未绑定的 `this` 导致控件禁用状态异常与保存流程中断。
- **测试 mock 的 UCI 解析缓存**：`uci_set` 写入后调用 `invalidate_cache()`，避免同进程同大小批量写入命中陈旧解析缓存。
- **版本缓存戳**：菜单入口更新为 `h5000m/netmode_v1_9_1_r5`，强制浏览器拉取新脚本。

### 测试

- 新增 Rust 单元测试 `parse_settings_updates_normalizes_and_rejects_invalid_values` 与集成测试 `set_settings_persists_and_rejects_invalid_without_partial_write`。
- Playwright 桌面（1280×800）与移动端（390×844）交互测试 44 项全部通过：抽屉/底部面板几何、遮罩与外部点击不关闭、脏状态与确认框、校验拦截、保存后显式关闭等。

## [v1.9.1-r4] — 2026-12-19

修复 LuCI 物理接口下拉框的候选与移动端显示问题，并为前端视图加入版本缓存戳。

### 修复

- **下拉框列出 LAN 桥接口**：`list-devices` 只按接口名前缀筛选，把 `br-lan` 端口 `eth1` 也放进了 WAN/5G 绑定候选。现在跳过带 `master`/`brport`/`upper_*` 的桥/绑定从接口以及带 `lower_*` 的 VLAN 等叠加设备，只返回物理上行口（实机为 `eth0`、`eth2`）。
- **移动端下拉框放大/样式异常**：移动端 `<select>` 字号低于 16px 会触发 iOS Safari 聚焦自动放大，且 Aurora 主题的 `select` 箭头/背景规则与页面自绘样式冲突。现在统一 `appearance:none`、清除主题背景图并用 CSS 自绘下拉箭头；移动端/粗指针设备强制 16px 字号；`option` 显式设置前景/背景色；下拉交互补全 `pointerdown`/`touchstart` 阻止冒泡，避免误触卡片切换。
- **前端视图无缓存失效**：LuCI 加载视图时查询串 `?v=` 取的是 LuCI 自身版本，更新插件 JS 后浏览器仍可能命中旧缓存。菜单改用带包版本戳的路径 `h5000m/netmode_v1_9_1_r4`（由 `tools/sync_view_stamp.py` 从 `netmode.js` 同步并校验），每次发版路径变化即可强制拉取新脚本。

### 测试

- 新增 `list_devices_skips_bridge_slaves_and_stacked_links` 单元测试。
- `cargo fmt --check`、`cargo clippy --all-targets --offline -- -D warnings`、`cargo test --offline -- --test-threads=1` 全部通过。
- `node --check`、`node tests/svg_audit.js ...`、`node tests/test_exit_card.js ...`、`tools/check_catalog.py`、`tools/sync_po.py --check`、`tools/sync_view_stamp.py --check` 全部通过；Chromium 注入 Aurora 主题复查下拉框样式。

## [v1.9.1-r3] — 2026-12-19

LuCI 页面排版与状态显示重做；手动唯一出口改为最高优先级并修复多条会阻塞/覆盖独占策略的后端路径。

### 变更

- **LuCI 视觉与排版**：重写页面样式与底部操作区层级。顶部 Hero 看板增加出口语义色条与响应式堆叠；出口卡片补充链路健康探测徽标、协议状态徽标与更清晰的选中/运行态边框；「设为首选出口」「仅用此出口」改为等高双按钮并区分主次与危险级别；底部状态与操作拆分为「同步状态 + 说明 + 操作按钮」两层，移动端自动单列全宽；完善暗黑模式、键盘焦点、选中态可读性与加载骨架样式。
- **手动唯一出口最高优先级**：`仅用此出口` 点击即调用 `set <mode>`，不再依赖底部“保存并应用策略”，也不再因 `switchBusy/applying` 被静默拦截；在自动切换或对齐进行中点击会立即下发并抢占，界面显示最高优先级提示与进度。

### 修复

- **对齐任务期间手动请求被吞**：`cmd_set` 原先只要 `switch_in_progress()` 就返回 `rc=3` 并假设在飞任务会读取 `requested_mode`，但 align/reconcile 不会做这种 pickup，导致用户在自动对齐期间选择唯一出口时请求被静默丢弃。现在仅对真正的 switch worker 做委派；align 占状态时立即排队/启动 switch worker 等锁执行。switch worker 等待锁期间会先采纳最新 `requested_mode/gen`，并且每轮都重新加载配置，避免用旧模式回滚或先执行过期请求。
- **独占模式未隔离备用的直接路由**：`apply_group_holes` 的 `_mode` 参数此前未生效，且按 commit 前快照的旧 metric 删除路由（commit 后备用已降为 metric 50）导致删不掉；现在独占模式对所有协议族把备用的 `defaultroute=0` 并依据实时 FIB 删除其默认路由，`verify_commit` 也要求备用在 IPv4/IPv6 都无默认路由。
- **独占模式被自动降级切走**：`reconcile_align` 在首选出口被健康判定为 degraded 时仍会 failover 到备用；现在 `is_only()` 下禁止向备用对齐（`align_to` 亦拒绝）、不做健康 failover、不等待 failback 确认，并在每次 reconcile 持续执行独占隔离；split/rescue 分支同样不会选择备用。
- **strict=0 单栈独占出口仍被 IPv6 阻塞**：目标出口的 IPv6 section 存在但无可用默认路由时，`verify_group_priority` 会报 `ipv6_no_default_route` 导致回滚；现在 `strict_dual_stack=0` 下将其视为可用的单栈出口，同时把缺失协议族纳入 hole 停靠（`group_hole_families`），确保不会产生 IPv6 分流或泄漏。`prepare_group` 也按策略只在目标为当前出口时打开 `defaultroute`。

### 测试

- `cargo fmt --check`、`cargo clippy --all-targets --offline -- -D warnings`、`cargo test --offline -- --test-threads=1`：41 单元 + 24 集成全部通过。
- 新增回归：对齐进行中手动 `set` 不被丢弃；独占模式首选 degraded 时不 failover 且双族备用全部 `defaultroute=0`；strict=0 单栈独占出口缺少 IPv6 可提交、但备用 IPv6 泄漏仍拒绝。
- `node --check`、`node tests/svg_audit.js ...`、`node tests/test_exit_card.js ...`（149 项）及 `tools/check_catalog.py` / `sync_po.py --check` 通过；Chromium 实际渲染桌面/移动/暗黑/切换中/独占模式页面检查。

## [v1.9.1-r2] — 2026-12-19

后端异步化改造（Tokio current-thread 运行时）并修复健康状态被定向刷新覆盖导致的两个现场问题。

### 变更

- **Tokio 异步运行时**：引入 `tokio`（仅 `rt`/`time`/`process`/`sync`/`net`/`macros`/`io-util`，不启用多线程运行时）。`source/command.rs` 用 `tokio::process` + 并发读写管道替代 `try_wait` + 20ms 轮询；UCI、ubus、ifup、vendor 同步全部 async。
- **并发采集**：`read_live_state` 对所有参与接口的 `ubus call network.interface.* status` 做 JoinSet 并发预取并写入进程内缓存；`status` 路径的无线关联列表（iwinfo assoclist）同样并发，且 `read_live_state` 与 `wireless_state` 用 `tokio::join!` 同时执行；`cmd_status` 与 `write-status-cache` 复用同一份快照。
- **异步探针**：ICMP（ping socket 优先、raw 回退）、TCP connect、DNS 均改为非阻塞 socket + `AsyncFd` + `tokio::time::timeout`，不再为每个 target×dev 阻塞一个 OS 线程；`ping_targets_once`、`gateway_reachable`、`tcp_score` 用 JoinSet 发起并在首个成功后取消其余任务；所有读写等待都受探测 deadline 约束。
- **健康评分并发化**：四个 (group, family) 的 verdict 探测与其 Gateway/TCP/DNS 分层评分并发执行，`score_group` 拆为可复用纯函数与异步探测层，权重（Link20/GW20/ICMP30/TCP15/DNS15）保持不变。
- **锁等待异步化**：`state::acquire_lock_async` 以 100ms 粒度等待且总时长仍受 `wait_s` 限制，不阻塞线程；`hotplug_notify` 的排队等待合并为一次有界锁等待。

### 修复

- **定向健康刷新覆盖另一出口（现场症状：`health check: wan=unknown/unknown`）**：`refresh_health_group()` 原先只探测目标组，却把另一组的 verdict/streak/score 按空值重写为 `unknown`/低分，并推进全局 `ts`；设备上 `fm350v6/ifdown` 约每 30 秒触发一次热插拔，导致 WAN 健康状态被持续抹掉。现在保留未刷新组的缓存 verdict/streak/score，定向刷新也不再推进全量 `ts`，不会饿死全量健康轮次。
- **`group_degraded()` 忽略 `strict_dual_stack=0`**：原实现遍历所有 capable family（含 IPv6），与 `group_complete()`/`group_complete_online()` 在非严格双栈下跳过 IPv6 的语义不一致；一边健康的长失效 IPv6 streak（现场 `wan6_fail=248`）会让健康的 IPv4 WAN 被判「degraded」，在 cooldown 到期后反复 failback → failover 抖动。现在非严格双栈下 IPv6 不参与退化判定。
- **`release_lock()` 属主校验**：仅在锁目录 `pid` 文件仍指向当前进程时才删除，避免抢锁/陈旧锁回收后误删其他写者的合法锁。

### 实机验证（ImmortalWrt 25.12-SNAPSHOT，aarch64 Cortex-A53）

- `h5000m-netmode status` 单次耗时：0.118s → **0.026s**（10 次平均，约 4.5×）；只读命令输出与旧二进制一致（动态 `switch_age`/`probe_ts` 除外）。
- 隔离健康探测（`H5000M_HEALTH_STATE=/tmp/...`，同一组目标）：8.38s → **4.02s**（约 2.1×），verdict 与 streak 一致。
- 部署带 115s 看门狗与 `/root` 备份自动回滚；重启后服务运行、默认路由保持、健康日志稳定为 `wan=1/0 modem=1/unknown`，健康出口按 `mode=wan_first` 稳定回切到 WAN，不再抖动。
- 预编译二进制体积：`h5000m-netmode` 668072 → 830528 字节；`h5000m-netmode-status` 411864 → 411864 字节。

### 测试

- 新增集成测试 `targeted_health_refresh_preserves_the_other_group_and_ts`：定向刷新 modem 时 WAN verdict/streak/score 与 `ts` 保持不变。
- 新增集成测试 `ipv6_failure_does_not_degrade_an_exit_when_not_strict`：`strict_dual_stack=0` 时高 `wan6_fail` 不得把健康的 IPv4 WAN 判为 degraded。
- 新增单元测试 `icmp_points_match_legacy_weights`。
- `cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`cargo test`（41 单元 + 21 集成 + 4 netns）全部通过。

### 变更文件

- 构建：`Cargo.toml`、`Cargo.lock`、`Makefile`（`PKG_RELEASE` 1→2）
- 后端：`src/system/command.rs`、`src/config/uci.rs`、`src/state.rs`、`src/probe/{mod,icmp,tcp}.rs`、`src/health/{mod,score}.rs`、`src/network/mod.rs`、`src/status.rs`、`src/switch/{budget,mod,transaction}.rs`、`src/reconcile.rs`、`src/rpc.rs`
- 测试：`tests/backend_logic.rs`、`tests/common/mod.rs`
- 文档：`README.md`、`CHANGELOG.md`
- 产物：`root/usr/sbin/h5000m-netmode{,-status}`（aarch64 musl 静态重建）

## [v1.9.1] — 2026-11-19

新增插件总开关（全局启用/停用），并纳入此前 v1.9.0-r5 的断网修复，作为正式版发布。

### 新增

- **全局开关 `settings.enabled`（默认 1）**：LuCI 页面底部新增「插件：已开启/已关闭」总开关按钮，点击调用后端 `set-enabled 0|1`，UCI 配置与状态保存一致。关闭后插件不执行任何路由/策略操作：dispatch 拒绝全部变更类命令（退出码 65），`reconcile_body()` / `apply_policy()` 双重短路，init.d 不注册看门狗、hotplug 脚本直接跳过；只读的 `status` 仍可用并上报 `enabled=0`。
- **关闭即恢复默认路由**：从开启切到关闭时，`set-enabled 0` 一次性把所有被停靠的 `defaultroute=0` 恢复为 1，并对「已有地址但无默认路由」的段触发 `ifup`，确保关闭插件不会导致断网。开启后正常监管在下一个 watch tick / 热插拔 / `apply` 自动恢复。
- **向后兼容**：存量配置缺少 `enabled` 选项时默认视为开启；`uci-defaults` 仅在缺项时补默认值，不覆盖用户设定。
- `status` 新增 `enabled` 字段；`watcher` 在总开关关闭时上报 `off`。

### 测试

- 新增 `disabled_plugin_never_mutates_routes`、`missing_enabled_option_defaults_to_on`：验证关闭态不写任何路由策略、变更命令返回 65、status 上报 enabled，以及缺省配置默认开启。
- `cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`cargo test`（39 单元 + 19 集成 + 4 netns）、JS/SVG/exit-card（149 项）、catalogue 校验全部通过。

### 变更文件

- 后端：`src/config/mod.rs`、`src/reconcile.rs`、`src/rpc.rs`、`src/switch/transaction.rs`、`src/status.rs`
- 前端：`htdocs/luci-static/resources/view/h5000m/netmode.js`、`po/zh_Hans/h5000m-netmode.po`
- 系统：`root/etc/config/h5000m_netmode`、`root/etc/uci-defaults/90-h5000m-netmode`、`root/etc/init.d/h5000m-netmode`、`root/etc/hotplug.d/iface/95-h5000m-netmode`
- 测试：`tests/backend_logic.rs`
- 产物：`root/usr/sbin/h5000m-netmode{,-status}`（aarch64 musl 静态重建）
- 打包：`Makefile`（`PKG_VERSION` 1.9.0→1.9.1，`PKG_RELEASE` 重置 1）、`Cargo.toml`

## [v1.9.0-r5] — 2026-11-19

修复 issue #4 的现场复发：模组配置段仍在、但设备并未建立时（如 fm350 `enabled=0`，`/etc/config/network` 里残留 `modem` 接口段，却没有对应的 netdev/地址/路由），r4 的 `group_complete()` 仍把「UCI section 存在」当作出口可用，看门狗据此把出口救援到这个不存在的模组，并停靠掉有线 WAN 唯一的默认路由（`network.wan.defaultroute=0`），导致整机及下挂设备全部无法上网。

### 修复

- **停靠门槛升级为「真实就绪」**：`apply_group_holes()` 不再只凭 UCI section 存在就认定出口可用，改为要求目标出口至少有一个协议族同时具备 section + 设备 + 地址 + 默认路由（`group_family_ready()`）。死 section 不再有资格停靠备用出口。
- **禁止停靠唯一有效出口**：停靠前检查该协议族当前默认路由是否正由备用出口（WAN）持有、且目标出口没有替代路由；若是则拒绝停靠，避免把整机唯一的 `0.0.0.0/0` 移除。
- **救援目标增加就绪硬门槛**：`reconcile_align()` 的 rescue 分支在选择 primary/backup 前，要求目标至少有一个协议族真实就绪。`group_complete_online()` 的缓存 verdict 在开机或 `health_check=0` 时可能为 `unknown`，此前仍会触发救援并连带停靠 WAN。
- **收窄 IPv6 降级白名单**：`verify_commit()` 原先把所有 `ipv6_` 错误在 `strict_dual_stack=0` 下静默降级为成功，导致 `ipv6_ambiguous_metric_*` / `ipv6_no_default_route` 这类结构性错误被放过，把「救援到不存在的模组」标记为 `COMMITTED/ok`。现在仅 `ipv6_unreachable` / `ipv6_commit_failed` / `ipv6_not_ready` 可降级。

### 测试

- `tests/backend_logic.rs` 新增 `dead_modem_section_never_parks_the_only_wan_exit`：复现「modem 段存在但无设备、WAN 为唯一出口、lo 残留 metric=FFFFFFFF 的 IPv6 默认路由」的现场，断言不写 `defaultroute=0`、不记录救援 target/reason、modem 不 ready/online。
- `cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`cargo test`（39 单元 + 17 集成 + 4 netns）全部通过。

### 变更文件

- 后端：`src/switch/transaction.rs`、`src/reconcile.rs`
- 测试：`tests/backend_logic.rs`
- 产物：`root/usr/sbin/h5000m-netmode{,-status}`（aarch64 musl 静态重建）
- 打包：`Makefile`（`PKG_RELEASE` 4 → 5）

## [v1.9.0-r4] — 2026-11-19

修复 issue #4：开机早于 netifd / 模组管理器建面时，看门狗把「尚未被发现的模组出口」误判为完整出口并向其救援，顺带把有线 WAN 的默认路由停靠（`defaultroute=0`）；此后 WAN 即使拿到 DHCP 也永远 `unknown`。同时修复 `ubus` 二进制路径硬编码导致的 `wan_up=0` 误报。

### 修复

- **开机把 WAN 默认路由停靠掉（issue #4 主因）**：`group_complete()` 在出口的 UCI section 还不存在时（模组管理器尚未写出 `config interface 'USB'`），两个协议族都不参与判定，循环空转后返回 `true`——「什么都没检查」被当成「完整」。`verify_group_online()` 同样在零个族上直接返回成功，`apply_group_holes()` 随后按「模组不支持 IPv4/IPv6」把 WAN / WAN6 的 `defaultroute` 写成 0。现在：完整性要求至少一个参与族；在线校验在零族时返回 `no_usable_family`；停靠前要求目标至少有一个可用族，且仅在提交成功后才执行。被写进 UCI 的 `defaultroute=0` 会跨重启保留，因此看门狗每轮还会把策略首选出口的显式 `defaultroute=0` 恢复为 1（只碰首选出口自己的 section，不动备用的合法停靠）。
- **自动对齐不再恢复目标策略**：`align_to()` 直接探测/提交，不调用 `prepare_group()`，所以因停靠而失去默认路由的目标永远无法重新就绪，只能靠手动切换恢复。现在对齐前先恢复目标自身的 `metric` / `defaultroute` / `auto`，对「有地址但无默认路由」的族显式 `ifup` 让 netifd 重装路由（最多等 2 秒），并用恢复后的快照做在线校验、提交后的快照做 verify。
- **`ubus` 路径硬编码**：默认 `/usr/bin/ubus` 在 H5000M 固件上不存在（实际在 `/bin/ubus`），`network.interface.* status` 全部返回空，`wan_up` / `wan_available` 恒为 0。现按 `command -v` 语义解析：`H5000M_UBUS_BIN` 接缝 → `PATH` → `/bin/ubus` 等已知路径；`uci`、`ifup` 同样处理。
- **对齐告警文案纠正**：原先把「备用出口不能成为现役出口」写反了，现在明确指出是现役出口不能承载该协议族。

### 测试

- `tests/backend_logic.rs` 新增 4 例：开机无模组 section 不得救援/停靠（旧实现实测写出 `set network.wan.defaultroute=0`、`set network.wan6.defaultroute=0`、`ipv6_owner=modem`）；被停靠的首选出口会被看门狗恢复；自动对齐前会恢复目标策略；`ubus` 从 `PATH` 解析。
- 单元测试：零 section 的组不完整/不在线，`apply_group_holes` 拒绝为空组停靠。
- `cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`cargo test`（39 单元 + 16 集成 + 4 netns）全部通过。

### 变更文件

- 后端：`src/network/mod.rs`、`src/switch/{transaction,mod}.rs`、`src/reconcile.rs`、`src/system/command.rs`、`src/config/uci.rs`、`src/health/mod.rs`（clippy lint）
- 测试：`tests/backend_logic.rs`
- 产物：`root/usr/sbin/h5000m-netmode{,-status}`（aarch64 musl 静态重建）
- 打包：`Makefile`（`PKG_RELEASE` 3 → 4）

## [未发布] — 2026-11-12

### 变更

- **移除 ci-diag 诊断日志分支发布**：`ci.yml` 的「Download the check logs」与「Publish the check logs to the ci-diag branch」两步删除——诊断日志仍以每次运行的 `ci-logs` artifact 形式保留在 Actions 里，不再向仓库推送独立分支；远端 `ci-diag` 分支一并清理。
- **CI 全量升级**：`.github/workflows/ci.yml`、`release.yml` 共 8 处 `uses:` 升级 ——
  `actions/checkout@v4` → `v7`、`actions/upload-artifact@v4` → `v7`、
  `actions/download-artifact@v4` → `v8`。
- GitHub 已于 2026-09-23 从托管 runner 移除 Node 20 运行时，仍声明 `node20` 的 action 会被强制跑在 Node 24 上并打印 `Node.js 20 is deprecated` 告警，属于未验证状态；本次按各 action 的 `action.yml` 逐一核对 `runs.using` 后统一升级。
- **仅改 CI 配置**：项目源码、`node-version` / `python-version` / `go-version` 等工具链版本、产物命名与 Release 流程均未改动。告警指的是 action 自身声明的运行时，不是项目构建所用的 Node 版本。
  交叉编译目标、日志/产物下载路径与校验脚本均未改动。

### 测试

- 升级后全仓复扫 59 个工作流/Action 文件：`node20` / `node16` / `node12` 引用残留为 0，所有 YAML 均可解析。

## [v1.9.2] — 2026-10-19

修复实机"接口在通、页面报链路离线"的误报，接入 v1.9.x 后端的运行面证据字段。曾短暂加入的有线兜底（`eth-candidates` / `eth-fallback`）管理面板按用户要求整体移除（UCI 侧 `eth_fallback` 选项仍由后端自治，前端不再读写）。

### 修复

- **链路状态误报"链路离线"**（实机：`wan_carrier=1`、`addr4_wan=1`、默认路由经 eth1、健康探测在线，但 netifd `wan_up=0`/`wan_available=0`）：`connectionState()` 原来只按 netifd 的 up/available 标志判活，接口 up 标志与真实数据面脱节时就误报。现引入后端 v1.9.x 的运行面证据——`group_online_*`（真实发包探测）与 `*_4_ready/addr4_*`、`*_6_ready/addr6_*`（内核地址与默认路由快照）——任一成立即判"已接通运行"，netifd 标志仅作为兜底路径保留。

### 新增

- **接口映射来源徽标**：接口绑定下拉框旁显示 `自动`/`手动`（来自 `wan_device_source`/`modem_device_source`），说明当前值是后端自动判定还是用户指定。
- **meta 栏如实化**：静态文案"双栈对称原则：强制 IPv6 伴随 IPv4"与后端实际行为不符（strict_dual_stack=0 时允许单栈切换），改为按 `strict_dual_stack` 显示"严格双栈/宽松单栈"；健康探测一并显示后端通过阈值（如 `2/3`）。

### 移除

- **有线兜底出口面板**：`loadEthCandidates()` / `ethFallbackPanel()` / `applyEthFallback()` 及配套 CSS、renderKey 轮询项全部删除；`eth-candidates` / `eth-fallback get|set` 仍由后端 CLI 提供，仅前端不再暴露。

### 测试

- `tests/svg_audit.js` 字段契约扩展：`group_online_*`、`addr4_/addr6_*`、`*_device_source` 走 computed key 展开。
- `tests/test_exit_card.js` 149 项断言零改动通过（新增证据字段在测试基线中缺省，不改变既有分支）。
- `tools/sync_po.py` 重新生成目录，`check_catalog` 与 `msgfmt --check` 通过。

### 变更文件

- `htdocs/luci-static/resources/view/h5000m/netmode.js`、`tests/svg_audit.js`、`po/zh_Hans/h5000m-netmode.po`、`Makefile`（PKG_RELEASE）

## [v1.9.1] — 2026-10-19

LuCI 前端适配 v1.9.x Rust 后端并整体简化：删除 8 宫格状态仪表矩阵（约 200 行装饰层），分流修复改走新后端的 `align` 命令。

### 变更

- **分流修复改用 `align` 命令**：旧前端调用的同步 `reconcile` 在新后端中是看门狗/hotplug 共用的内部串行化通道，不再是 UI 动作；「一键对齐」现调用专用 `align` 命令（默认立即返回、fork align-worker 后台推进），等待逻辑保持「等 split=0 条件收敛」不变。
- **分流告警接入 `split_detail`**：分流时附此后端给出的明细（`ipv4=<dev> ipv6=<dev>`），用户可直接看到每个协议族实际由哪个物理口承载。
- **删除 8 宫格状态矩阵**：`statusTiles()` / `loadingTiles()` 及其 CSS（`h5net-stat-*`）、专属动效（`svg-spin*`、`h5-expand`、`h5-bounce-eq`、`h5-flow-dot` 等）全部移除；同等信息由 hero 出口卡与双链路卡承载，首屏渲染与每轮 repaint 的 DOM 开销明显下降。

### 测试

- `tests/svg_audit.js` 重写为简化后视图的契约审计：SVG 数量 15 → 6、移除瓦片 tone/骨架空帧断言、新增「瓦片矩阵必须保持移除」「分流必须走 `align`」「告警必须带 `split_detail`」三条回归守卫；前后端字段契约审计保留（视图读取的 42 个字段全部由 `src/status.rs` 输出）。
- `tests/test_exit_card.js` 149 项断言零改动通过（hero 卡结构未动）。
- `tools/sync_po.py` 重新生成目录（157 条），`check_catalog` 与 `msgfmt --check` 通过。

### 变更文件

- `htdocs/luci-static/resources/view/h5000m/netmode.js`（1806 → 1601 行）、`tests/svg_audit.js`、`po/zh_Hans/h5000m-netmode.po`、`Makefile`（PKG_RELEASE）

## [v1.9.0-r1] — 2026-10-19

网络切换逻辑优化与冗余代码清理：切换耗时、并发安全与测试体系的全面重构。除下方条目外，本版并入原「未发布」（现 [v1.8.5-r8]）的 `src/Makefile` 打包修复。

### 性能（实测于 ImmortalWrt SNAPSHOT aarch64 实机）

- **正向切换 22.7s → 5.47s**（`set modem_first --wait`）：根因是 `WAIT_IPV6` 烧满 20s 等待窗口——FM350 模组的 `modem0_6`（dhcpv6）永久 `pending` 且无全球地址。现 `strict_dual_stack=0` 下目标族**完全无地址**时封顶 `NONSTRICT_NOADDR_WAIT_CAP=5` 秒即单栈继续（实测该阶段 5.10s）；已有地址的族保留完整窗口。反向切换 0.52s → 0.28s。
- **稳定态零扰动**：看门狗 tick 在收敛状态下不写任何文件、不改任何路由、不产生任何日志（实测 35 秒 / 3-4 个 tick：state 文件 md5 与 mtime 不变、路由表 md5 不变、logread 零新增）。
- **每 tick 重复查询消除**：UCI 解析改为 mtime+size 校验的进程内缓存（此前每 tick 全文件重复解析 20+ 次）；路由表与接口地址改为快照级缓存（每快照各解析一次，此前 10+ 次）；ubus section 状态快照级缓存（此前每 tick 4 次 fork）；`remember_routes` 四个 key 合并为单次写；健康探测四族并行（thread::scope，此前顺序探测持锁可达 30s+）；切换事务的 UCI 写入合并为单次 `uci batch`（失败逐行回退）。
- **切换后不再强制二轮探测**：worker 收尾 reconcile 改为非强制（此前每次切换后全族探测再跑一遍，约 2 倍墙钟时间）。

### 并发（单写入者协议）

- **gen 代次协议**：`set` 只递增 `gen` 并记录 `requested_mode`；worker 在每个阶段边界与每轮等待内检查，**首个路由写入前**发现新请求即中止当前事务（`superseded`，非错误）并立即执行最新请求；首写之后先完成或回滚再执行新请求，绝不留半提交状态。
- **看门狗持锁**：watch tick 先抢写锁（有界 1 秒），锁忙即跳过本 tick，不再与切换/hotplug 竞赛出两个写者。
- **Hotplug 事件合并加固**：debounce marker 由持锁后才移除（等待窗口内的事件并入本轮）；锁竞争最多等 `NOTIFY_LOCK_RETRY_S=15` 秒后丢弃事件并委托看门狗收敛（事件永不丢失）；marker 属主死亡或超窗自动回收。修复 marker 路径 bug：`with_extension("state.debounce")` 对无扩展名的 state 文件会生成 `state.state.debounce`，改为后缀追加（`<state>.debounce`）。
- **worker 锁重试轮**：用户请求优先于自动 pass——switch worker 对非切换写者多等 `SWITCH_LOCK_RETRY_ROUNDS` 轮；对切换中 worker 则委托 gen 协议。

### 修复

- **phases 字段 off-by-one**：阶段耗时被记到下一阶段名下（20 秒的 WAIT_IPV6 显示为 VERIFY_IPV4 22.09s），曾把延迟排查引向错误方向。现耗时记入刚结束的阶段（`CURRENT_PHASE`），且重开同阶段不再记空条目。详见 FIXES.md 12.5 / 12.6。
- **dns_servers_of 硬编码**：原以字面 `"modem"`/`"modem6"` 匹配 section，实机实际是 `modem0`/`modem0_6`，modem 侧 DNS 永远报空。现从快照的 section 解析。
- **对齐冷却漏洞**：冷却此前只从「最后成功」计时，失败的对齐每看门狗周期无限重试探测死目标。现失败同样消耗冷却（`last_align_attempt_ts`）。
- **already-governs 不记录 applied_mode**：命中「策略已生效」快速路径的 `set` 不写 `applied_mode`，worker 的最新请求循环据此误判重跑。现一并写入。
- **默认配置清理**：删除孤儿项 `status_cache`（`AppConfig` 已无此字段，前端也不读）。

### 冗余代码清理

- 删除死代码：`normalize_mode`、`switch_busy`、`gateway_probe`、`health_targets`、`run_health_round`、`winner_metric`、`has_default_route_any`、`group_gateway`、`list_netdevs`、`dev_info`、`current_mode`、`uci_gen_bump`（空函数）、`AppConfig` 的 `eth_fallback`/`status_cache` 字段、`_routes_used`/`has_targets`。
- 合并重复实现：`switch_worker` 与 `cmd_switch_worker` 两份 worker 逻辑合一；`render_status` 拆分为可复用的渲染函数。

### 测试

- 新增 `src/bin/h5000m-test-mocks.rs`：uci / ubus / ifup 三合一 mock 守护进程（按文件名分角色，mini-uci 解析与渲染保留 section type）。
- 新增 `tests/common/mod.rs`（`Scenario` 脚手架：场景目录、环境接缝、fixtures 工厂、`real_kernel` 模式）与 `H5M_MOCK_EXE` 运行时覆盖（设备上跑测试时替换编译期嵌入的构建机路径）。
- 新增 `tests/backend_logic.rs`（12 例确定性集成测试：gen 协议、superseded 中止、事件合并、看门狗让锁、陈旧锁回收、稳定态零扰动、TUN 归属、抖动序列、并发 notify 单 marker、阶段归属回归、冷却消耗）——实机 12/12 通过。
- 新增 `tests/backend_netns.rs`（4 例真内核 netns 测试，`H5_NETNS_TEST=1` 门控）——本机为 Windows、实机 BusyBox 无 `unshare`，无法执行，如实标记为待验证项；无门控时自动跳过（实测 4/4 正确 skip）。
- 修复测试 fixture 的 `/proc/net/route` 网关字节序（内核是小端 hex，fixture 曾写大端导致网关 IP 反转）。
- `tests/run_tests.sh` 标记废弃：针对旧 shell 后端的 PATH mock 契约，对 Rust 后端的绝对路径调用（`/sbin/uci` 等）不生效，在设备上误跑会触碰真实配置；新测试体系见 README。

### 变更文件

- 后端核心：`src/switch/{mod,transaction}.rs`（状态机重写、批量写、gen 协议）、`src/rpc.rs`（worker 合一、锁协议、notify 加固）、`src/reconcile.rs`、`src/health/mod.rs`（并行探测）、`src/status.rs`、`src/network/{mod,routes,sysfs,netlink}.rs`（缓存层）、`src/config/{mod,uci}.rs`（解析缓存、batch、接缝）、`src/system/{clock,command}.rs`、`src/types/mod.rs`、`src/probe/mod.rs`
- 新增：`src/bin/h5000m-test-mocks.rs`、`tests/common/mod.rs`、`tests/backend_logic.rs`、`tests/backend_netns.rs`
- 文档：`README.md`（并发协议与测试体系说明）、`FIXES.md`（12.5 / 12.6）、`root/etc/config/h5000m_netmode`（删 status_cache）
- 产物：`root/usr/sbin/h5000m-netmode{,-status}`（随本版重建，CI 比对一致）

## [v1.8.5-r8] — 2026-09-29（原「未发布」）

产物二进制与 r7 完全一致，`PKG_RELEASE` 随 v1.9.0 一并递增发布。r7 之后的 `src/Makefile` 修复见下方条目（已随 v1.9.0 发布）。

### 修复

- **`src/` 缺少 Makefile 导致下游 OpenWrt 打包失败（新增 `src/Makefile`）**：后端重写为 Rust crate 后，`src/` 下只有 `.rs` 源码、没有 Makefile。而 `feeds/luci/luci.mk` 两个分支的判定条件并不一致——`Build/Compile` 依据 `$(wildcard ${CURDIR}/src/Makefile)`（要求有 Makefile），`Package/.../install` 依据 `$(wildcard ${CURDIR}/src)`（只要目录存在）。于是踩中「有目录、无 Makefile」的组合：Compile 被跳过、`ipkg-install` 目录永不生成，install 阶段却仍执行 `Build/Install/Default`，即 `make -C $(PKG_BUILD_DIR)/src install`，make 报 `*** No rule to make target 'install'.  Stop.` 并以 **exit code 2** 退出，表现为 luci.mk 末尾 `BuildPackage` 展开的打包规则报错（`luci.mk:408`），进而 `package/Makefile:255` → `toplevel.mk:268` 层层上抛、中断整个 `world` 编译。2026-09-29 下游 `LianXia233/OpenWRT-CI`（5 个定时工作流 / 17 个 job）与 `LianXia233/H5000M-CI-Qmodem`（MTK-AUTO #100 + OWRT-ALL #76 共 6 个 job）在 x86_64 与 aarch64_cortex-a53 上同时失败即此因，且 9-27 那批构建尚且全绿——`src/` 由 `c68ac211`（2026-09-28，rewrite backend as single static Rust ELF）引入，9-29 是首个带 `src/` 的下游构建。现补上 `src/Makefile` 让两个分支判定对齐：`compile` / `clean` 为空操作（buildroot 内没有 Rust 工具链，两个静态 ELF 仍由 `scripts/build-rust.sh` 交叉编译后随仓库发布在 `root/usr/sbin/` 下），`install` 只把已发布的 `h5000m-netmode` 与 `h5000m-netmode-status` 拷贝进 `DESTDIR` 供 luci.mk 收集进 `ipkg-install`。已按 buildroot 调用方式实测：`DESTDIR="$(PKG_INSTALL_DIR)"` 由 `MAKE_INSTALL_FLAGS` 传入（`include/package-defaults.mk`），`make install DESTDIR=...` 与 `make clean compile` 均正常退出，产物与原先一致。

### 变更文件

- `src/Makefile` — 新增（不参与编译的判定补丁：空 `compile` / `clean`，`install` 拷贝已发布的 ELF 到 `DESTDIR`）

## [v1.8.5-r7] — 2026-09-29

r6 实测双向切换时序取证暴露的 worker 侧同构缺陷。

### 修复

- **切换 worker 的 post-switch reconcile 使用启动时冻结的配置
  （`src/rpc.rs`）**：`cmd_switch_worker` 在切换成功后立即执行
  `reconcile_body(cfg, ...)`，但 `cfg` 是 worker 进程启动时加载的——手动
  `set` 切换期间 policy 已切到新 mode，用旧 mode reconcile 等于让 worker
  **亲手把刚提交的 FIB 拖回旧出口**（r6 实测：`set wan_first --wait` 本体
  0.60s 提交成功，5 秒后被 worker 的 `align -> modem (failback)` 拉回，
  2 分钟后看门狗才用 cooldown 窗口纠正）。这是冻结状态缺陷链的第三处
  实例（S1 的 WAIT 冻结快照、r6 的 watcher 冻结配置），现 reconcile 前
  `AppConfig::load()` 重读，与 watcher 修复同构。

### 验证记录（r5/r6 修复本体）

- r5 standby 实时化：双向切换本体全部成功（wan→modem 22.43s、modem→wan
  0.60s），r4 时代的 `ipv4_standby_not_demoted` 必败场景已消除。
- r6 watcher 重载：看门狗最终按新 uci mode 收敛（00:47:13 align -> wan），
  自动 failback 正常工作。

## [v1.8.5-r6] — 2026-09-29

r5 部署实测中暴露：手动切换本体已成功，但数秒后被看门狗拉回旧出口。

### 修复

- **看门狗循环使用启动时冻结的配置（`src/rpc.rs`）**：`run_watch` 的
  `AppConfig` 是进程启动时加载的一份快照，循环内从不重读。用户手动
  `set modem_first` 只写 uci，不重启 watcher —— reconcile 每轮仍按旧
  `mode=wan_first` 判定 primary=wan，在手动切换成功 2 秒后执行
  `align -> wan (failback)` 把 FIB 拖回旧出口（r5 部署实测：
  `switch committed: wan -> modem in 22.43s` 后随即被拉回）。这同时违背
  「手动设置高于一切」原则。现每轮 tick 调用 `AppConfig::load()` 重读配置
  （uci 读取为毫秒级开销，10s 周期完全可承受），手动变更在下一轮 reconcile
  即被尊重；`watch_interval` 自身的变更延迟一轮生效。

### 验证（r5 修复本体）

r5 的 standby 实时化修复已实机验证成功：watcher 自动 failback
（`last_align_reason=failback`）、手动 `set modem_first --wait` 切换本体
22.43s 提交成功且 VERIFY_TARGET 通过——r4 时期该路径必然
`ipv4_standby_not_demoted` 误判回滚，r6 解决的是其后的看门狗回拖。

## [v1.8.5-r5] — 2026-09-29

本次修复「WAN 口实际正常、手动切回却必然失败回滚」的验证环节缺陷。实机日志铁证：
commit 阶段 promote/demote 全部成功（`ipv4 default -> wan (metric 10)`、
`ipv4 standby -> modem (metric 50)` 均已落 FIB），紧接着被
`ipv4_standby_not_demoted` 判死并回滚 —— 链路无罪，判定有罪。

### 修复

- **`verify_group_priority` 的 standby 检查混用陈旧快照与实时 FIB
  （`src/switch/transaction.rs`）**：该检查把 `snap.group_route(other, fam)`
  （切换开始时捕获的快照）与 `routes::winning_default(fam)`（commit 后的实时
  FIB）直接比较。任何「从 active 切到对面」的完整切换，快照里 previous 组的
  metric 恰好是 ACTIVE_METRIC(10)，与 commit 后 winner 的 10 相等 ——
  `10 <= 10` 必然误判为「standby 未降级」并回滚。此前切到 modem_first 侥幸
  成功，只因当时快照里 wan 已是热备 metric 50（天然满足 strictly below），
  掩盖了问题的结构性。现 standby 的 metric 改由 `routes::slot_metric` 从实时
  FIB 采集（与 P2/S1 同一修复哲学：状态机判定基于实时数据，快照只用于设备
  归属这类不随切换瞬变的输入）；此修复同时覆盖 reconcile 的 align 路径。
- **VERIFY_TARGET 第一次 verify 使用 commit 前快照（`src/switch/mod.rs`）**：
  切换状态机在 commit 后直接以旧快照调用 `verify_commit`，
  `verify_excluded_families` 等其余快照谓词同样会看到「手术前」的世界。现
  verify 首次调用前 `read_live_state()` 刷新快照（S1 修复在 VERIFY 阶段的
  同构补齐），settle 后的第二次 verify 本就用新快照、不受影响。

### 边界说明

- `network.fm350` 自带的 metric 30 原生静态默认路由不受插件管理，demote 只
  replace 插件自建条目（10 → 50）。当前 ACTIVE=10 / STANDBY=50 下，热备语义
  保持（30 仍严格高于 active 位）；仅当未来把 ACTIVE_METRIC 调到 30 以上时
  需要重新评估该条目的处置。

## [v1.8.5-r4] — 2026-09-28

本次修复健康探测与切换判定链的七个叠加缺陷。实机表现：`wan4_ready=0`、`addr4_wan=0`、
probe 恒 `unknown`（`attempts=3 ok=0 need=2`）、切换被 `ipv4_not_ready` 误判回滚、
看门狗不自动 failback；而手工 `ping -I eth0/eth2` 双双可达 —— 链路正常，判定链路坏死。

### 修复

- **IPv4 ping socket 未 bind ident（`src/probe/icmp.rs`）**：内核 ping socket 要求先
  `bind()` 到 ident 端口——未绑定时 `inet_sport=0`，socket 不进内核 ping 哈希表，
  `ping_lookup` 匹配不到任何回包（`SKB_DROP_REASON_NO_SOCKET` 全部丢弃），recv 必然
  超时，**v4 探测确定性 100% 失败**（与手工 ping 正常完全吻合）。现按 iputils 同款
  语义在 sendto 前 `bind(INADDR_ANY, htons(id))`，EADDRINUSE 时 id 递增重试（并发
  探测线程各持独立 ident）；IPv6 ping socket 同样补齐。这是 probe 恒 `ok=0` 的
  直接根因。
- **切换等待循环检查冻结快照（`src/switch/mod.rs`）**：`wait_group_family` 在循环中
  反复检查 worker 启动时读取的那份 LiveSnapshot，从不重读内核状态——目标接口若在
  切换开始后才就绪（warm/ifup 生效），等待循环永远看不到，15 秒超时后以
  `ipv4_not_ready` 回滚（用户看到的「切换失败：目标出口的 IPv4 未在限时内就绪」）。
  现在每轮轮询后 `read_live_state()` 刷新快照。
- **`group_complete` 无视 `strict_dual_stack`（`src/network/mod.rs`）**：该判定对每个
  capable 族（含 IPv6）要求结构就绪 + verdict up，与 strict=0 下切换状态机「v6 失败
  仅告警」的语义不一致——坏掉的 IPv6 把 `group_ready_*` / `group_online_*` 恒压 0，
  reconcile 的 failback 门（`group_complete_online`）因此永不放行，FIB 不迁移。
  现 strict=0 时 IPv6 不参与 group 判定（IPv4 是主备切换的裁决族），切换/回切/状态
  三处语义对齐。
- **IPv4 地址枚举架构性失效（`src/network/sysfs.rs`）**：原实现解析
  `/proc/net/fib_trie`，但该文件只给 scope 标签（`| /32 link LOCAL`），**根本不含
  设备名**，任何内核格式下都拼不出有效的 (dev, addr) 对 —— `dev_has_family_address`
  恒 false，`wan4_ready` / `modem4_ready` / `addr4_*` 全部钉死在 0。这是 probe 恒
  unknown（readiness 门拦截，探测从未执行）、切换在 WaitIpv4 阶段 15 秒超时后
  `ipv4_not_ready` 回滚的共同根因。现改为 `SIOCGIFCONF` ioctl 枚举（`ip addr` 的
  内核数据源），纯字节解析器 `parse_ifconf` 附跨平台单测。
- **IPv4 目标地址字节序双重转换（`src/probe/icmp.rs`、`src/probe/tcp.rs`）**：
  `u32::from_ne_bytes(octets()).to_be()` 在小端机上把目的地址反转（223.5.5.5 →
  5.5.5.223）。`octets()` 本身就是网络字节序内存序列，`from_ne_bytes` 后不得再转。
- **IPv6 回包解析越界偏移（`src/probe/icmp.rs`）**：raw IPv6 socket 的 recv 缓冲
  **不含 IPv6 头**（RFC 3542），原代码照搬 raw IPv4 习惯跳过 40 字节，读到包尾之外
  的零填充区，`icmp[0] != 129` 恒 false —— 即使回包在线也判 `ok=0`（对应日志
  `ipv6 probe failed: attempts=3 ok=0 need=2`）。现从缓冲头直接解析，并附
  `IPV6_CHECKSUM` 显式声明。
- **ping socket 受 `ping_group_range` 门控时无回退（`src/probe/icmp.rs`）**：DGRAM
  ping socket 创建失败（EACCES）时错误被吞成 false。现按 iputils 同款语义双路径化：
  ping socket 优先（内核按 ident 分发回包，type 命中即可信），失败自动降级 raw
  socket（回包含 IPv4 头按 IHL 剥离、按 type+ident 过滤并发探测者的流量）；接收
  循环以硬截止时间重挂 `SO_RCVTIMEO`，RA/NS 等无关 ICMP 不再污染判定，也不会
  挂死切换。

## [v1.8.5-r3] — 2026-09-28

### 修复

- **`json_bool` 无法解析 ubus 的 pretty JSON（`src/network/mod.rs`）**：ubus 返回的
  接口状态是带缩进的 JSON（`"up":\ttrue`，冒号后有空白），字段扫描没有跳过冒号后的
  空白，所有 `up` / `available` 布尔量在真实 netifd 上恒判 false —— `group_ready_*`、
  `group_online_*` 全 0，健康检查报 unknown，看门狗因此永远不触发 failback/救援。
  现读取前先 `trim_start()`，并附 pretty JSON 回归测试。

## [v1.8.5-r2] — 2026-09-28

### 修复

- **`uci_get` 三段式键查询恒返回空（`src/config/uci.rs`）**：键拆分误用
  `splitn(3, '.')`，第二次 `next()` 已把 section 名切出，`option` 恒为空串，
  所有 `cfg.section.option` 形式的读取（如 `network.wan.device`）在真实设备上
  恒返回空 —— `wan_device` / `modem_device` 因此保持空白，WAN 与 5G 的物理
  接口解析全部失效。现改为 `split_once` 逐段拆分（新 `split_key()`），并附
  三段/两段键的回归测试。`uci_has_key` 的同类隐患一并修正（三段键现在语义
  正确：检查 option 是否存在）。
  注：v1.8.5-r1 已包含 interface_sections 修复但被本缺陷掩盖了设备解析效果。

## [v1.8.5] — 2026-09-28

本次解决实机上一组「WAN 与 5G 全部显示 eth0 / 第三方路由接管 / 5G 硬件未配置」的连锁故障，
并让外部路由（mwan3 / VPN / daed 等）与物理出口监管解耦。

### 修复

- **设备发现根因（`src/config/uci.rs`）**：`interface_sections()` 此前按
  `opts.get("type") == "interface"` 过滤 UCI section，但 `parse_uci` 从不存储 section 头部
  的类型（`config interface 'wan'` 的 `interface`），该条件在所有真实设备上恒为假 ——
  network 的接口 section 永远发现不了，modem 分组永远不成立（页面显示「硬件未配置」），
  下拉框回退到前端伪造的 `eth0/eth1/eth2`。现改为直接解析 `config <type> '<name>'`
  头部（新增 `section_types()`），并附真实 network 文件的回归测试
  （`config device` section 与幽灵注释行不得泄漏）。
- **IPv6 不再回滚已成功的 IPv4 切换**：新增 `verify_commit()`，`strict_dual_stack=0`
  （新默认）下 `ipv6_*` 验证失败降级为告警；`reconcile` 与切换状态机的全部
  VERIFY_TARGET 校验点统一走该函数。
- **双角色冲突拒绝**：`set-device-map` 对「device 已绑定到另一角色」直接拒绝
  （exit 64 + 日志），前端同步改为本地拦截提示，不再静默把另一角色顶到别的接口。
- **日志可读性**：syslog 行改为 `[netmode] [<ts>] <LEVEL> <module>: <message>`，
  module tag 不再丢失；init.d 的 stderr 与 hotplug 通知接入 syslog。

### 新增

- **外部路由三字段状态契约**：`status` 新增 `external_route`（外部路由是否持有默认路由）、
  `external_route_source`（`tun` / 检测到的策略引擎名：mwan3、daed、sing-box、openclash、
  clash、passwall、homeproxy / `unknown`）、`external_physical_owner`（非隧道承载设备的
  角色归属）。插件不退场：外部路由只享调度权，物理出口主备监管仍归本插件。
- **前端如实展示**：`loadDeviceMap()` 删除本地猜测 fallback（`['eth0','eth1','eth2']` 与
  `{wan:'eth1',modem:'eth2'}`），后端不可达时显式提示；外部路由提示拆分为
  路由来源 / 实际物理承载两行结构化展示；`set-device-map` 失败时透传后端 stderr。

### 构建链

- `scripts/build-release.sh`：video feed（github.com 托管、本包无依赖）在解压后剔除；
  SDK 压缩包 sha256 校验通过时复用缓存；解压后把 `staging_dir/host/bin` 的悬空 symlink
  重新指向本机同名工具（官方打包机的 `/usr/bin/gcc` 在其他主机上不存在）；显式关闭
  `LUCI_CSSTIDY` / `LUCI_UTMIN`（本包无 css/ut 资源，csstidy 源码托管在 github.com）。
- `scripts/build-rust.sh` 产物随本版本重新提交（含上述全部后端修复）。

## [v1.8.4] — 2026-09-28

### 修复

- **对齐/救援路径补上族停靠**：`apply_group_holes` 此前只在 `set` 切换状态机里调用，
  `align_to`（一键对齐、看门狗 failback/救援走的同一条路径）提交单栈出口后从不停靠
  备用出口缺失族的默认路由，造成「IPv4 走新出口、IPv6 留在旧出口」的分流。现在对齐
  提交后同样停靠，并在停靠失败时判对齐失败。

## [v1.8.3] — 2026-09-28

本次解决「切换失败：目标出口没有 IPv6 接口（双栈出口要求，拒绝切换）」：IPv6 从此不再阻塞主备切换。

### 修复

- **IPv6 缺失不再拒绝切换**：族参与判定改为纯结构能力（目标出口有该族的接口成员才参与），
  `strict_dual_stack` 不再把结构性缺失的 IPv6 强行纳入要求集。没有 IPv6 成员的出口按
  单栈直接切换，预检不再产出 `ipv6_not_configured` 拒绝。
- **看门狗可以救援/回切到无 IPv6 的出口**：`group_complete` / `group_complete_online` /
  `group_degraded` 随判定同步改为按能力评估，此前 `strict_dual_stack=1` 会让健康检查、
  故障转移与救援全部无视一个「只有 IPv4 可用」的完好出口。
- **单栈提交后防分流**：`apply_group_holes` / `verify_excluded_families` 改为按能力执行
  （不再被 `strict_dual_stack=1` 跳过）——活动出口缺失的族，其备用出口默认路由会被停靠
  （`defaultroute=0` + 删路由），IPv4/IPv6 不会各自走不同上行。
- **`strict_dual_stack` 语义收敛为「IPv6 探测门禁」（默认 0）**：
  - `0`（新默认）：IPv6 等待超时、探测失败、提交失败、settle 后复核失败都只告警不回滚，
    IPv4 单栈照常切换/对齐；
  - `1`：恢复强双栈——目标出口有 IPv6 成员时必须等待、探测、提交全部通过，否则拒绝并回滚；
    但结构性缺失（根本没有 IPv6 成员）在任何取值下都不再拒绝。
- 前端 `ipv6_not_configured` 文案映射保留（兼容旧状态文件），后端不再产出该原因码。

### 兼容性

- 升级后默认行为变化：此前 `strict_dual_stack` 缺省为 1（无 IPv6 即拒绝切换），现缺省为 0。
  需要「IPv6 必须随行，否则宁可拒绝切换」的部署请在 UCI 显式设 `strict_dual_stack='1'`。
- 设备上已有配置若显式写有 `strict_dual_stack='1'`，升级后仍会生效（conffile 保留），需手工改 0。

## [v1.8.2] — 2026-09-28

本次为缺陷修复版本，修复 Rust 化之后出口切换在实机上不可用等一组问题。

### 修复

- **netlink 报文构造**（`src/network/netlink.rs`）：`struct rtmsg` 此前只写 9 字节
  （实际 12 字节，`rtm_flags` 是 `u32`），且 `rtm_type` 写 0（`RTN_UNSPEC`）。两者都会让
  内核以 `-EINVAL` 拒绝，而本程序没有任何 `ip route` 兜底路径，切换提交/回滚/热备路由
  全部依赖这一条路 —— 实机上切换会直接落到 `FAILED`。现已补齐 12 字节并写
  `RTN_UNICAST(1)`，并在临时网络命名空间内对真实内核逐项验证
  （NEWROUTE / 同 metric 换槽 / DELROUTE）。
- **`route_proto` 语义错误**：原来用 `RTM_GETROUTE` 做单次查询，而它是*查表*语义，
  内核返回的是"到某目的地的最佳路由"（实测返回了本地路由），并非 (设备, 网关, metric)
  指定的那条。改为 `RTM_GETROUTE + NLM_F_DUMP` 后在用户态按 (dst_len=0, oif, gw, metric)
  过滤，并修正 `rtm_protocol` 的读取偏移（rtmsg 偏移 5，原代码读的是偏移 8 的
  `rtm_flags`）。孤儿路由回收的 `is_route_boot` 守卫因此才真正生效。
- **`reap_orphan_routes`**：无网关的默认路由不再删除 —— 设备消失时内核已清掉其路由，
  而仅凭 metric 删除可能命中仍在使用的路由。
- **`uci` 写入补上超时**：`uci_exec` 此前用无界的 `output()`，与它自己的注释相反；
  `uci commit` 持有 UCI 文件锁，卡住会永久占用切换 worker。
- **子进程输出不再被截断**：`run_bounded` 以前先判进程退出再读管道，快命令（ubus）
  的尾部输出会被丢弃；现在退出后把管道切回阻塞并读至 EOF 再判定。
- **热插拔去抖标记不再可能永久残留**：标记目录写入持有者 pid，并在每次事件前清理
  "持有者已死"或"超过 4 倍去抖窗口"的陈旧标记。此前 notify 进程被 SIGKILL 后标记留在
  `/var/run`，后续所有接口事件都会被静默合并跳过，故障切换不再发生。
- **一键 align 真正绕过冷却**：`align_to` 此前把 force 硬编码为 false。
- **锁的 stale 竞态**：两个进程同时判定锁陈旧时会各建一次目录、同时持锁；现在建锁后
  回读 pid 确认持有者是自己，并限制 stale 清理次数。
- **`ubus call iwinfo assoclist`** 的设备名改为 JSON 转义后再拼接。

### 构建 / 工程

- 新增 `scripts/build-rust.sh`：从 `src/` 重建 `root/usr/sbin` 下的两个二进制。
- `scripts/build-release.sh` 在打包前自动执行上述编译，发布包内的后端始终来自当前源码。
- CI 新增一步：逐字节比对编译输出与仓库内的预编译产物，不一致时告警并上传本次产物。
- 健壮性收尾：`uci_exec` 改为组合式写法、`run_bounded` 排空管道时处理读取返回值、
  `acquire_lock` 加竞争上界（避免两个进程同时判定锁陈旧而反复重试）、netlink dump
  设置接收超时并显式忽略 `setsockopt` 返回值 —— 均为通过 `clippy -D warnings` 所需。
- `src/network/sysfs.rs`、`src/network/routes.rs` 新增 `H5000M_SYSFS_NET` /
  `H5000M_PROC_NET` 重定向，供确定性测试注入假内核状态。
- 新增 `tests/netlink_netns.py`：在临时网络命名空间内用真实内核验证 netlink 报文布局
  （新增/换槽/删除/协议号回读，8 项断言），并接入 CI。单元测试只能断言我们"造出的字节"，
  断言不了内核对这些字节的反应 —— 本次两个布局 bug 都属于后者。
- CI 新增 `autofix` 任务：main 分支上若 `src/` 的编译结果与仓库内的预编译产物不一致，
  或 `cargo fmt --check` 有差异，自动在同一提交里修正并回推。产物漂移与格式漂移从此不必
  依赖人工记得跑脚本（若仓库 Actions 令牌为只读则降级为警告）。
- CI 的格式检查不再拦住后续步骤：此前 `cargo fmt --check` 一旦失败，clippy、单元测试、
  真内核 netlink 验证会被全部跳过，一个空白符差异就能把真正的破坏藏住。现在 main 上降级
  为警告（由 `autofix` 修），PR 上仍是硬门禁；三步检查的输出另存为 `ci-logs` 产物。
- 修复 netlink 真内核验证在 GitHub runner 上的假失败：ubuntu-24.04 镜像默认开启
  `apparmor_restrict_unprivileged_userns`，非特权 `unshare -n` 被内核拒绝（EPERM）。
  CI 步骤内先放开该限制使检查真正运行；`tests/netlink_netns.py` 同时修正跳过判定 ——
  `unshare(1)` 自身失败时以非零退出码加 stderr 诊断结束、不抛 Python 异常，原来的
  `except` 接不住，导致"应跳过"的路径以 rc=1 让 CI 失败。现按 stderr 中的 unshare
  诊断识别为跳过，子进程检查真实失败仍照常报错。
- `src/probe/icmp.rs` 改用推断类型填充 `timeval.tv_sec`，移除对已弃用别名
  `libc::time_t` 的引用（musl 目标下的 clippy 告警；musl 1.2.0 起 `time_t` 为 64 位，
  推断写法对 glibc/musl 均正确）。
- 修复 SDK 发布构建（Build Release）失败：Rust 化后 `src/`（Cargo 工程）随打包脚本
  进入 SDK 包目录，命中上游 `luci.mk` 的 `ifneq ($(wildcard ${CURDIR}/src),)` 规则，
  `Package/install` 随之执行 `Build/Install/Default`（`make -C <build_dir> install`），
  而无 Makefile 的 Cargo 工程没有该目标，报 `No rule to make target 'install'`。
  本包按设计仅发布预编译静态产物（`root/usr/sbin`，构建环境无 Rust 工具链），
  现将 `src/`、`Cargo.toml`、`Cargo.lock` 排除出 SDK 包目录，并在 rsync 后加泄漏断言，
  泄漏在 SDK 构建前 1 秒内显式失败。
- `PKG_VERSION` 与 Cargo 版本同步升至 1.8.2。

### 已知遗留

- `root/usr/sbin/h5000m-netmode*` 仍是 v1.8.1 编译的旧产物（本次改动环境无 Rust 工具链，
  无法交叉编译）。它不包含上述任何修复，安装后仍会表现为切换失败。推到 main 后 CI 的
  `autofix` 任务会自动补上；或在本地执行 `scripts/build-rust.sh` 并连同产物一起提交。

## [v1.8.1] — 2026-09-28

版本号提升并触发 CI 编译：GitHub Actions 由 shell 检查改造为 Rust 编译工作流。

### 构建 / CI

- **CI 改为 Rust 编译工作流**：`cargo fmt --check` / `cargo clippy --all-targets -- -D warnings` /
  `cargo test` / `cargo build --release --target aarch64-unknown-linux-musl`，并断言产物为
  `statically linked` 的 aarch64 ELF、`root/usr/sbin/*` 保持 100755。
- 保留前端检查：`node --check`、`jq empty`、`msgfmt`、目录同步检查、exit-card 测试；
  `svg_audit` 的字段契约核对对象由 shell 后端改为 `src/status.rs`。
- 剩余 shell 文件（init.d / hotplug.d / uci-defaults）继续 `sh -n` 检查。
- `PKG_VERSION` 与 Cargo 版本同步升至 1.8.1。

## [v1.8.0] — 2026-09-28

后端整体 **Rust 化重构**：`root/usr/sbin/h5000m-netmode` 与 `h5000m-netmode-status` 由 shell
脚本替换为单个 **aarch64 静态链接 Rust ELF**（musl，不依赖任何运行时），随插件包一次安装/卸载。
**前端零修改**：页面结构、菜单、中文文案、RPC 方法、参数与返回格式全部保持兼容。

### 重构

- **CLI / RPC 契约不变**：全部子命令（status / set / align / switch-worker / align-worker /
  notify / watch / reconcile / health / iface-role / list-devices / get-device-map /
  set-device-map / eth-candidates / eth-fallback / now-cs）行为、stdout 行格式与退出码
  （64 非法、3 忙排队、0 已启动）逐字节对齐原 shell 后端，LuCI 前端无需任何修改。
- **多文件模块架构**：`config / network / probe / health / switch / reconcile / state /
  system / status / rpc` 十个职责模块 + 极薄 `main.rs`，禁止单文件巨型后端。
- **读路径全部原生化**：路由/地址/网关状态直接读 `/proc/net/route`、`/proc/net/ipv6_route`、
  `/proc/net/fib_trie`、`/proc/net/if_inet6` 与 `/sys/class/net/*`；UCI 配置在进程内解析；
  仅剩每接口 up/available/pending、无线状态、关联列表三个 ubus 查询，且带 5s 上限。
- **写路径最小化**：网络指标写入经 `/sbin/uci`（保留 UCI 文件锁与 `config_change` 通知，
  低频）；路由切换走 **netlink**（RTM_NEWROUTE + NLM_F_CREATE|NLM_F_REPLACE 原子替代），
  不再派生 `ip` 命令。
- **worker 模型不变**：`set`/`align` 立即返回并派发后台 worker，LuCI 轮询 `status`；
  并发由 mkdir 锁 + pid + `/proc` 存活判定排他，请求 gen 最多拾取 3 轮。

### 新增

- **六层健康检测**（Rust 原生实现）：Link/carrier、Gateway、ICMP（IPv4 ping socket 与
  IPv6 ICMPv6 echo + 伪头校验和）、TCP connect（默认关闭）、DNS、HTTPS（预留扩展）；
  探测全部 **SO_BINDTODEVICE 绑定目标 WAN**，杜绝流量走错出口导致误判。
- **并行探测**：同族多目标、多族检查在线程池并行执行，任一成功即早退。
- **分层健康评分**（仅报告、不门控切换）：Link+20 / Gateway+20 / ICMP+30 / TCP+15 / DNS+15，
  状态 healthy / degraded / suspect / failed；自动切换仍沿用原连续失败门限语义。
- **探测目标国内化**：默认 `223.5.5.5 119.29.29.29`、IPv6 `2400:3200::1 2402:4e00::`，
  不把 114.114.114.114 作为强制目标。

### 优化

- **消除固定 sleep**：无 `sleep 1` 类秒级固定等待；全部改为条件轮询 + 预算上限
  （IPv4 15s / IPv6 20s / 总预算 60s / 探测 2/3 / 对齐冷却 20s / hotplug 合并 2s）。
- **减少 fork / exec**：状态轮询路径（LuCI 高频调用 `h5000m-netmode-status`）从
  「数百次 fork + 多次 ubus」降为「一次快照文件读取 + 条件命中零子进程」。
- **IPv4 / IPv6 同一事务**：`apply_policy` 双族同步写 metric / defaultroute / auto
  （auto 恒 1，IPv6 永不禁用）；`commit_family` 先提升目标（metric 10）再降旧主
  （metric 50），无空窗；回滚仅当旧主仍可用时才回。
- **快照缓存**：`h5000m-netmode-status` 以 `gen:applied_mode` 为代次标记，切换中直接
  重放 worker 的任务行，TTL 3 秒，冷路径才付一次完整 status。

### 构建 / 打包

- Cargo 工程：`libc` 唯一依赖，release 用 `opt-level=s + lto + panic=abort + strip`。
- 交叉编译验证：`aarch64-unknown-linux-musl`，`file` 显示 `statically linked`，
  `ldd` 显示 `not a dynamic executable`；主后端约 601 KB、状态程序约 397 KB。
- 插件包仍为单包安装：LuCI 前端 + Rust ELF + UCI 配置 + init + hotplug + RPC 一次装完；
  卸载时一并移除。

### 测试

- `cargo check` / `cargo test`（24 用例）/ `cargo clippy --all-targets`（0 警告）/
  `cargo fmt --check` / `cargo build --release` 全部通过；
- 本机冒烟：`now-cs` / `list-devices` / `health` / `status` 正常退出；
- 未连接 OpenWrt 实机，未进行 192.168.10.1 验证；毫秒级为目标，性能数据均基于静态
  分析与模拟，不代表实机实测。

## [v1.7.1] — 2026-09-28

修复主备切换的**锁竞争、完成判定与前端锁定窗口**，并恢复 CI 全绿。

### 修复

- **用户点击的切换可能被静默丢弃**：切换 worker 此前只等 2 秒拿写锁，而切换自身会触发 ifup / hotplug，
  hotplug 路径持有同一把写锁跑 reconcile，用户发起的切换于是被丢（`switch worker skipped: another
  writer holds the lock`），请求 gen 已前进但 `applied_mode` 未变，前端据此误报「切换完成」。
  现把等锁上限提到 10 秒；仍拿不到锁就写终态 `state=FAILED reason=lock_busy` 并刷新 started 时间戳，
  请求「要么执行、要么明确失败」，不再静默消失。
- **前端把 `set` 返回值当完成信号**：rpcd 的 `file.exec` 在延迟回复路径上存在竞态，同一条 `set` 可能
  <1s 返回、也可能吃满 30s 超时，返回值不可作为完成信号，按钮因此被锁住约 19s，同时提前认为任务已
  完成、卡片角色停留在旧模式。现在发出请求后最多等 1.5s 宽限，随后一律回设备读只读状态判定
  （`switch_started` 前进或 mode 已等于目标才算完成，避免把上一个任务的终态误判为本次完成），
  轮询收紧到 400ms，并新增 `lock_busy` 的中文提示。
- **状态快照缓存缺 `switch_*` 字段族**：`h5000m-netmode-status` 的快照缓存未覆盖新状态机的
  `switch_*` 字段，剥旧值后重放会把这些字段清空。现补齐字段族并为缓存标记代次（`gen:applied_mode`）。

### 修复（构建 / CI）

- **po 目录与源码脱节导致 CI 红**：新视图新增的 19 条 msgid（加载中、正在读取策略…、正在读取出口…等）
  未同步进 `po/zh_Hans/h5000m-netmode.po`，且残留 1 条 stale（`对齐失败：`），`sync_po.py --check`
  失败。重新生成目录（179 条）。
- **后端在 dash 上整体不可用**：`section_status_json` 的 memo key 消毒由 `tr -c` 改写成
  `${1//[^a-zA-Z0-9]/_}` 模式替换——这是 bashism：dash 在运行时报 `Bad substitution` 并以 rc=2 退出
  （`sh -n` 看不到），导致 status / switch 全部路径在 CI（dash）上不可用，且要等 po 检查修好后才会
  暴露。改回 POSIX 的 `tr` 写法，dash 与 BusyBox ash 均兼容。

### 测试

- `tests/run_tests.sh` 410 条断言全绿（含「前导零时钟仍能提交」回归）；`sync_po.py --check`、
  `check_catalog.py --self-test`、`msgfmt --check`、`svg_audit`、`test_exit_card`、全量 `sh -n`、
  `node --check`、`jq empty` 全部通过。

## [v1.7.0] — 2026-09-24

本次把「切换网络」从**重建接口**改成**移动默认路由优先级**，并把切换做成后端后台任务：点击立即返回、
页面只读状态轮询进度，中途失败自动回滚，全程不出现「两个出口同时不可用」的窗口。

### 新增

- **切换即换默认路由，不再 ifdown/ifup**：`set <mode>` 用 `ip route replace` / `ip -6 route replace`
  原子地把目标出口提升到活动槽位（metric 10）、旧出口降到热备槽位（metric 50）。旧出口全程可用，
  没有接口重建，没有 `network` / `firewall` 重启，IPv4 与 IPv6 同步移动。
- **强双栈出口门禁（`strict_dual_stack`，默认 1）**：目标出口必须 IPv4 与 IPv6 都通过结构就绪、连通性探测与
  切换后优先级复核才提交；没有 IPv6 的出口会被明确拒绝（`ipv6_not_configured`）并回滚，不再通过关闭
  IPv6 去凑一个单栈出口。
- **后台任务与进度反馈**：`set` 只创建任务后立即返回（rc 0；已有任务在跑时 rc 3 且本次请求排队），真正执行
  在后台完成；LuCI 通过只读 `status` 轮询状态机（切换中自动把轮询收紧到 1 秒），显示阶段、目标出口、
  两族当前出口、耗时与失败原因。HTTP/ubus 调用永远不会被切换阻塞。
- **有限等待 + 自动回滚**：IPv4 等待 15s、IPv6 等待 20s、总预算 60s、探测 2/3 次、失败门限 3 轮、
  对齐冷却 20s、Hotplug 合并窗口 2s，全部有上限。任何超时或提交失败都回到「原来那个完整双栈出口」，
  且只回滚**真正改动过**的部分。
- **显式状态机**：`PREPARING_TARGET → WAIT_IPV4 → WAIT_IPV6 → VERIFY_IPV4 → VERIFY_IPV6 → SWITCHING →
  VERIFY_TARGET → COMMITTED / ROLLBACK → FAILED`，每一步写状态文件（`switch_state` / `switch_message` /
  `switch_phases` / `switch_elapsed` / `switch_reason`），`status` 可直接读取。
- **热备与抑制振荡**：切换后旧出口保留 metric 50 的热备默认路由；健康探测需连续 `probe_fail_streak` 轮失败
  才判定出口降级并整体切换；回切需要 `align_confirm` 次连续确认；切换与对齐都受 `switch_cooldown` 限速，
  避免 WAN ↔ 5G 抖动。

### 修复

- **切换预算可能「开局即过期」，约十分之一的切换误判目标不可达**：`now_cs` 取 `/proc/uptime` 的百分位时，
  `08` 这类以 0 开头的两位字符串被 shell 当作**非法八进制**字面量，整条算术表达式失败、时钟输出为空，
  预算退化成 `$(( + 3000 ))`。此时探测在第一次尝试后就被预算检查打断（2/3 门限永远不满足），健康的目标被
  判「不可达」并回滚 —— 现象与「5G 掉线」一模一样。现按十进制剥离前导零；读不到时钟时取消预算，
  而不是伪造一个。
- **手动接口映射被静默丢弃**：`discover_groups` 应用手工映射后，`read_live_state` 会按 UCI section 重新填一遍
  同名设备字段，覆盖掉刚写入的映射。于是「绑定物理接口」下拉框保存的接口对判定、探测、路由比较全都不生效。
  现在手工映射在读取 section 状态**之后**应用。
- **失败的切换会对正常出口做无谓的路由搬家**：失败路径无条件执行回滚，即使失败发生在提交之前
  （目标未就绪 / 探测不通）也会对活动槽位做两次 replace 并把目标塞进热备槽位。现在只回滚真正提交过的部分，
  提交前失败不动任何路由。
- **只有一个族有默认路由时被误报为「出口分流」**，并把 `ipv6_owner` 写成 `split`；现在这种「另一个族压根没有
  出口」不再算分流，也不会去动它（更不会用删除 IPv6 默认路由的方式「对齐」）。
- **出口降级不切换**：活动出口的必需地址族连续失败达到 `probe_fail_streak` 且备用出口完整可达时，现在会把
  两个族整体切到备用出口；此前只记录健康度，出口一直留在半残链路上。
- 「一键对齐」成功后按实际承载两族的出口回写 `ipv6_owner`，不再残留 `split`。
- `gw_required` / `strict_dual_stack` 两个开关此前恒为真（`cfg_bool` 打印值但不返回状态），配置项形同虚设。

### 测试

- 测试套件重写为 `tests/run_tests.sh`，410 条断言全部通过，新增：切换提交与热备、目标未就绪不动旧出口、
  单栈目标被拒、半提交回滚、点击串行化（第二次点击返回 rc 3 并排队）、worker 死亡恢复、Hotplug 突发合并、
  单次探测失败不切换 / 连续失败才切换、对齐修复分流、时钟解析与「前导零时钟仍能提交」回归、
  以及「源码中不得出现 ifdown / network restart / IPv6 关闭类操作」的机制审计。
- 时钟解析与预算回归用例会钉住上面那个约 10% 的随机失败：它在修复前每次必现。

## [v1.6.5] — 2026-09-22

### 修复

- **重构透明代理 TUN 归属，只管理物理接口**：后端不再围绕 daed 状态文件维护代理出口，也不重载代理服务；
  HomeProxy、sing-box、daed 等创建的虚拟 TUN 只按本轮已判定的 IPv4 物理出口归属，避免把 TUN 当成第三个出口，
  同时确保切换网络 / 对齐出口只操作 WAN 与 5G 模组这些物理接口。兼容字段 `daed_exit_state` 保留并固定输出
  `none`。

## [v1.6.4] — 2026-09-22

### 修复

- **切换网络 / 一键对齐双栈出口时不再强制关闭备用出口 IPv6**：受管 IPv6 接口现在默认保持
  `auto=1`，重启后 `wan6` 与模组 IPv6 都可自动拉起；出口对齐只移动 `defaultroute`，并即时删除
  备用设备上的 IPv6 default route，避免备用 IPv6 接口被 `ifdown` 造成地址、会话和热备状态丢失。

## [v1.6.3] — 2026-09-20

本次修正一处**误报**：装了透明代理但没装 daed 的设备会永久显示「出口分流」，而「一键对齐双栈出口」
点了也毫无反应 —— 因为它要修的分流并不存在，真正出错的是判定本身。

### 修复

- **修复「一键对齐双栈出口」空转、隧道出口恒被误判为 `other`**：`run_watch` 每 10 秒执行一次
  `reconcile`，按钮走的也是同一条路径；但动作分发里的 `reconcile` 分支**提前 `exit 0`**，永远执行
  不到脚本尾部的 `reload_daed_on_exit_change`，而后者是**唯一**会创建
  `/var/run/h5000m-netmode.daed-exit` 的地方。于是该文件在「只跑 sing-box、没装 daed」的设备上从未
  被创建，`route_owner()` 对隧道设备的归因读不到记录，恒返回 `other`；`ACTIVE4=modem` 与
  `ACTIVE6=other` 不等，`split` 便永久为 1。现在把 `reload_daed_on_exit_change` 一并挂到
  `reconcile` 路径上（`run_reconcile()` 尾部）
- 该缺陷与 v1.6.2 同属一类：**逻辑本身正确，但调用路径不存在**，因而从不运行、不报错、也不留日志。
  实测该设备上带源地址的 `ip -6 route get` 显示 IPv6 物理出口本就是 `eth2`，与 IPv4 同路 —— 告警
  纯属误报，用户看到的「一键对齐无效」其实是后端判定无事可做
- 修复后 `active6=modem`、`split=0`、`daed_exit_state=modem`，页面提示由「出口分流异常」变为正常的
  降级说明，对齐按钮按设计自动隐去

### 变更

- **发布包不再压缩前端 JS**：`luci.mk` 的 `CONFIG_LUCI_JSMIN` 默认为开，发布包里的 `netmode.js`
  一直是 jsmin 的压缩产物（设备上 45124 字节 / 122 行，而仓库源码 49765 字节 / 1083 行），两者
  md5 天然不等，线上排障无法用 `diff` 直接比对源码，热更与回滚也只能重新打包。现在
  `scripts/build-release.sh` 同时关掉 `CONFIG_LUCI_JSMIN` 与 `LUCI_MINIFY_JS`，并新增构建后断言：
  在 `luci.mk` 写完、`mkpkg` 收纳之前的 `.pkgdir` 暂存目录里，把 `netmode.js` 与仓库源码逐字节
  比对，不一致即失败。代价是包体积增加约 22 KB
- 前端页面重写为 `.h5net-hero` / `.hero-*` 词汇，页头卡片改为左右两个同构半栏（左半报策略、
  右半报当前出口）

### 修复（构建）

- **压缩断言不再解 apk 容器**：断言最初直接 `tar -xzf` 解最终 `.apk`，而 OpenWrt 25.x 起
  apk-tools 3 的容器已换成 `ADB.pckg`（魔数 `ADBd`）—— 整包是一段 raw deflate，解出来是私有的
  段索引表，既不是 tar、也没有 gzip magic，`tar` 必然报 `gzip: stdin: not in gzip format` 并以
  退出码 2 结束。该失败与 JS 压缩开关无关，是**探测方式绑定了打包器格式**：上游一换格式，整个
  发布流程就整体红掉。现改为在 `.pkgdir` 暂存目录比对，该路径由 `luci.mk` 决定，与容器格式解耦
  （同级的 `ipkg-all` 收尾会被 `make` 清掉，而 `.pkgdir` 被显式保留，是稳定观察点）

### 测试

- `tests/svg_audit.js` 与 `tests/test_exit_card.js` 同步到新的类名体系与状态文案；两条测试各留一条
  守卫，防止已退役的 `eg-via-*` 三态出口动效被半途重新引入
- 后端套件 176 项、前端卡片 149 项、SVG 审计全部通过

### 注意

- 本次前端重写**移除了页头出口图标的 `eg-via-wan` / `eg-via-modem` / `eg-via-both` 三态动效**：
  旧版只有承载流量的那条方向路径在流动，新版两条始终同时流动，出口身份改由右半卡片的文字与
  配色表达。如需恢复该可视化能力，需连同测试断言一起加回

## [v1.6.2] — 2026-09-20

本次修正一处**静默失效**：看门狗服务在任何设备上都从未启动过，因为它的 init 脚本在仓库里没有执行位。

### 修复

- **修复 `/etc/init.d/h5000m-netmode` 缺少执行位导致看门狗从未启动**：该文件在 git 里记录为 `100644`，而 `/etc/rc.d/S95h5000m-netmode` 链接确实存在。procd 启动时 `execve` 失败，服务不启动，**且不产生任何日志**。实测设备上 `uci` 里 `watcher='1'`（配置已启用），但 `ps w | grep '[h]5000m-netmode'` 无进程、`ubus call service list` 里没有该服务、`/etc/init.d/h5000m-netmode status` 返回 `126`（Permission denied）、`h5000m-netmode status` 自报 `watcher=off`——README 与 FIXES 中反复依赖的「看门狗覆盖 hotplug 盲区」在实机上根本不存在。现把 init 脚本（以及同样被记成 `100644` 的 `tests/run_tests.sh`）改为 `100755`
- CI 新增「应可执行的脚本必须带执行位」断言。这类缺陷**无法**由任何「运行它」的检查发现：`sh -n` 与 `sh tests/run_tests.sh` 都是显式调用解释器，会绕过执行位；只能单独断言文件模式

## [v1.6.1] — 2026-09-20

本次修正一处**实机可见的本地化故障**：插件在中文环境下页面标题显示为英文。语言包装机正常、包管理器无告警、`msgfmt` 与既有 CI 检查全绿——故障因此长期隐身。

### 修复

- **修复页面标题在中文环境下显示英文（`Exit Priority`）**：标题文案定义在 `root/usr/share/luci/menu.d/luci-app-h5000m-netmode.json`，是英文 msgid，LuCI 通过 `.lmo` 语言包把它解析成中文。但 `po/zh_Hans/h5000m-netmode.po` 的 112 条条目**全部**是 `msgstr == msgid` 的恒等条目，而 `po2lmo` 会丢弃一切恒等条目（msgid 与 msgstr 同哈希，没有可查表的内容）；当结果目录零条目时它 `fclose()` 之后 `unlink()` 自己的输出并返回 0——语言包装得上、却**一个 `.lmo` 都没带**，`_()` 只能返回原文。v1.6.0 的发布包正是如此：i18n 包仅 980 字节、内容只有 `uci-defaults`，同族的 v1.4.0 是 2526 字节且带 `.lmo`。现在 `Exit Priority` / `Mobile Network` / `Ethernet` 有真实译文（出口优先级 / 移动网络 / 以太网）
- 修复出口卡片链路类型胶囊的英文无法被翻译：`badge` 取值是裸字面量 `'Ethernet'` / `'5G / LTE'`，从未经过 `_()`，因此语言包里写什么都只显示英文；现改为 `_('Ethernet')` / `_('5G / LTE')`（后者是跨语言通用的技术标签，刻意保持原样）

### 变更

- `tools/sync_po.py` 不再把所有条目写成 `msgstr = msgid`：新增显式 `TRANSLATIONS` 表，只有未列入的 msgid 才按恒等写出；`--check` 的比较由「只比 msgid 列表」改为「比 (msgid, msgstr) 对」，译文丢失会让 CI 失败，而不只是目录落后于源码
- 新增 `tools/check_catalog.py`：按 `po2lmo.c` 的实际规则复算哪些条目能在编译后存活，要求存活数不为零（否则产物被编译器自己删掉），并要求每个菜单标题都有非恒等译文；另带 `--self-test` 正负对照，证明这条检查真的会失败

### 测试

- CI 新增「语言包能否被 po2lmo 存活」检查（先跑 `--self-test` 再跑实际目录）；`scripts/build-release.sh` 在下载 SDK 之前跑同一对检查，发布流程因此不可能再产出「装得上、翻不出」的语言包
- 实测修复后编译产物 `h5000m-netmode.zh-cn.lmo` 为 92 字节 / 3 条存活条目（恒等条目按官方规则被丢弃）；实机页面标题由 `Exit Priority - OWRT` 变为 `出口优先级 - OWRT`，浏览器内 `_('Exit Priority')` 返回「出口优先级」
- 回归：设备后端套件 176 项断言 0 失败（BusyBox ash）、`tests/test_exit_card.js` 154 项 0 失败、`tests/svg_audit.js` 全通过

## [v1.6.0] — 2026-09-19

本次发布把界面从「渲染状态」推进到「承载状态」：出口卡片上方新增运行状态总览，8 个动态图标各自绑定一项真实后端字段；链路健康探测改为默认启用。

同一版本还修正一处**实机可见的误报**：设备同时使用拨号出口与透明代理时，页面把代理隧道判成第三个出口，于是 IPv4/IPv6 明明同走 5G 模组却持续显示「分流告警」，并引导用户去点「对齐出口」。同时重建了当时的翻译目录（该次重建本身引入了 v1.6.1 修复的恒等条目问题，详见 [FIXES.md](FIXES.md) 第十章）。

### 新增

- 界面新增**运行状态总览**：8 个动态 SVG 图标分别对应有线 WAN、5G 模组、无线 AP、转发出口、自动切换、IPv6 出口、链路检测与选路方式，图标旁的数值、配色与动画均取自 `status` 的实时输出，不做任何本地推断
- 后端 `status` 新增无线侧运行状态：`wifi_total`、`wifi_up`、`wifi_ssid`、`wifi_clients`（取自 `ubus call network.wireless status` 与 `ubus call iwinfo assoclist`；无无线模块的设备返回 0 且不影响 status 成功）
- 后端 `status` 新增 `watch_interval`，界面据此显示看门狗的真实周期
- 新增 UCI 配置项 `health_probe_interval`（默认 `60` 秒），限定两次健康探测的最小间隔；设为 `0` 表示不节流
- 出口卡片图标改为动态 SVG，并按链路分级状态换色、启停动画
- 页头新增**出口卡片**（取自设计稿 `.status` 组件）：说明当前实际承载流量的链路、真实网卡名与其在策略中的位置；备用链路接管时显式标注「已接管」，无出口或分流时降级为对应状态而不是沿用正常配色

### 变更

- **链路健康探测改为默认启用**（opt-out）：`health_check` 未设置即视为启用，只有显式写入 `0` / `off` / `false` / `no` 才关闭。旧版本写入的默认值 `0` 与「用户主动关闭」无法区分，因此由 `uci-defaults` 一次性迁移为 `1` 并落下迁移标记，迁移后再改回 `0` 不会被重装覆盖
- `health_check_enabled` 与看门狗 `watcher` 采用同一套 opt-out 语义，两个开关不再一个 opt-in、一个 opt-out
- 健康探测结论缓存新增时间戳，间隔内的复算复用缓存并直接返回，不再每 `watch_interval` 秒对蜂窝链路发起探测
- 图标静止成为有效结论：子系统未启用或无数据时转为灰底并停止动画，不再存在「持续转动却什么都没发生」的指示
- 运行状态总览不再渲染页内标题行（含 `<h2>`、说明文案与「随页面每 5 秒刷新」徽标）：每个图标自带名称、数值与说明，标题行只会与「网络出口」标题争夺同一视觉层级；同步从样式表中移除 `.h5net-stat-head` 与 `.h5net-stat-badge` 及其小屏规则
- 页头原有的胶囊状态徽标（`.h5net-active`）由出口卡片取代，其样式规则与 620px 分支一并移除；渲染键补充 `wan6_up` / `modem6_up`，避免 IPv6 侧通断变化时卡片不重绘
- 页头改为**一张合并卡片**：「网络出口」标题与出口卡片原本是两个并排的兄弟节点（标题是纯文本、旁边是卡片），现在是一张卡片的左右两半，共用同一套排版词汇。左半新增一枚按真实出口绘制动效的动态 SVG——左边路由器，右上有线插座、右下蜂窝信号格，两支链路各带一条流动虚线，**只有承载默认路由的那一支虚线流动并点亮对侧图形**，无出口或外部接管时整幅静止
- 两半各自陈述不同结论：左半是策略结论（主备就绪 / 无备用链路 / 单出口运行 / 策略被绕过 / 无默认路由 / 分流告警），右半是链路结论（在线 / 协商中 / 已断开 / 未配置…）。同一张卡片里写两遍「在线」只是同一条信息的副本，而「链路健康但备用已掉」恰恰是这套策略会悄悄失去的东西
- 状态胶囊的配色与卡片强调色解耦：两半的胶囊各带状态类（`is-up` / `is-pending` / `is-down` / `is-off`），映射与原先由 `--accent` 推出的颜色一一对应，右半渲染与合并前完全一致。卡片整体配色仍只由右半（链路）决定——否则「仅用此出口」这种刻意的选择会把整张卡片染成告警色，而那个颜色将不再意味着「此刻有问题」
- **重建 `po/zh_Hans/h5000m-netmode.po`**：原目录 69 条全部描述的是更早一版的界面（`Exit Mode` / `Exit policy` / `Preferred exit` 等），当前界面里已不存在这些字符串，而界面实际使用的 112 条 msgid 一条都没有——即翻译目录对现行页面完全无效。现由 `tools/sync_po.py` 从视图源码与菜单 JSON 直接生成，与代码保持一致（该脚本当时把每条都写成 `msgstr = msgid`，由此引入 v1.6.1 修复的恒等条目问题）
- CI 新增「翻译目录与源码同步」检查：`tools/sync_po.py --check` 在目录落后于源码时失败，避免它再次悄悄腐烂

### 修复

- 修复状态面板每 5 秒整块重建导致 SVG 动画从头重启、图标持续抖动的问题：引入渲染键比较，仅当参与渲染的字段（含未提交的本地编辑状态）发生变化时才重绘
- 修复设计稿中 Wi-Fi 图标缺少 `<svg>` 外层导致该图形完全不渲染的问题
- 修复出口卡片的响应式规则写成弱选择器（`.h5net-ecard{...}`）而被基础规则（`.h5net .h5net-ecard{...}`）压过、900px 以下完全不生效的问题：媒体查询不增加特异性，覆盖规则必须带同样的作用域前缀
- 修正出口卡片 `ring` / `wave` 两个关键帧的重名：本页已为总览图标定义了同名但语义不同的关键帧，直接照搬会静默改写总览图标的动效，卡片改用 `ec-ring` / `ec-wave`，渲染效果不变
- **修复透明代理隧道被误判为「其他路由」导致的分流误报**：状态里的出口归属由 `route_owner()` 判定，而它拿隧道的**网卡名**（如 `singtun0`，内核类型 `ARPHRD_NONE`）去和两条上行链路的物理网卡比对，永远不相等，于是 `active6` 变成 `other`，`split` 随之置 1。实测设备上 IPv4 默认路由走 `eth2`、IPv6 默认路由走 `singtun0`，而代理自身的出口记录（`daed_exit_state`）就是 `modem`——两条协议族实际都从 5G 模组出去。新增 `is_tunnel_device()` 按网卡类型识别隧道，并把隧道归属到代理正在使用的上行链路；不引入按名字硬编码的设备清单，因为设备名可由用户改动
- **修复 `split` 用网卡名而非出口归属作比较**：`split` 的语义是「两个协议族走了不同的上行链路」，因此比较对象应是解析后的归属（`active4` / `active6`），而不是原始网卡名。带代理时把 `egress6` 与 `egress4` 直接比较必然不等，修复前该判定在任何代理环境下都会假报分流。同时排除 `none`，让「完全没有默认路由」由它自己的状态表达，而不是伪装成分流
- 修复「出口已分流」提示文案在两处各写一份、容易互相漂移的问题：合并为 `splitSentence()` 单一来源

### 测试

- 断言数由 135 增至 162，新增无线状态解析、健康探测默认语义与探测节流三组用例
- 测试桩补全 `ubus call network.wireless status` 与 `ubus call iwinfo assoclist`，`jsonfilter` 桩支持通配路径（`@.*.up` 等）
- `tests/run_tests.sh` 支持按用例名过滤（第二个参数），便于单点复跑
- 新增 `tests/svg_audit.js`（Node，无需设备）：校验 14 个 SVG 片段平衡、16 个关键帧、动画类与规则双向绑定、状态色规则齐备、响应式选择器作用域、合并卡片的两半词汇齐备（含四个胶囊状态色规则、`h5net-head` 已彻底移除、窄屏改为纵向堆叠），以及**前后端字段契约**（前端读取的 34 个字段后端全部输出）
- 审计另行校验出口图标的状态绑定不被接错：每一支链路必须由各自的状态类点亮（`eg-via-wan .f-wan` 与 `eg-via-modem .f-modem`），交叉绑定会让图形把流量画向错误的出口；`eg-via-none` 刻意不设规则，默认渲染即「两支都不动」
- 新增 `tests/test_exit_card.js`（Node，无需设备，154 项断言）：出口卡片的四个分支中只有一个对应设备此刻的状态，其余分支若在真机上构造会改动路由，因此以桩加载模块源码逐一覆盖；并断言任何分支都不会复现设计稿「两张卡同时在线」的演示态。卡片合并后新增一节断言「一张卡片、两半」：卡片数为 1、半数为 2、每一半各自恰好一个图标框 / 标题 / 胶囊 / 详情行、两半的结论不得相同、图标标记的链路与 `active4` / `active6` 一致（连线不得交叉），以及策略结论的整条阶梯（分流 → 无默认路由 → 策略被绕过 → 单出口 → 无备用链路 → 主备就绪）
- CI 新增上述两个 Node 步骤，位于后端测试套件之前
- 新增 `tests/render_live.js`：把**实机抓取的 `status` 输出**灌进真实的 `statusPanel()` 渲染路径，逐区域打印页面会显示的文本。原有单测用桩数据，只能证明各分支内部自洽；本工具回答的是另一个问题——同一份设备数据经真实代码渲染后，各区域是否互相矛盾
- 断言数由 162 增至 176，新增 4 组用例覆盖隧道归属（归属到代理出口、不产生误报、真实分流仍被报出、无代理记录时保守归 `other`）与 `split` 判定

### 文档

- README 新增**界面预览**章节：H5000M 实机截图（`docs/preview.png`）配一张区块说明表，说明页头合并卡片、提示条、运行状态总览与出口卡片各自负责什么
- README「工作原理」改为 Mermaid 流程图：从卡片选择到 UCI 写入、看门狗复算、`ip route get` 判定出口、IPv6 收敛与 daed 重载，一条链路读下来；补充徽标（平台 / 前端 / 后端）与文末文档索引
- README 补充页头合并卡片两半的字段来源表，并新增三条相关常见问题（图标虚线在动表示什么、左半「无备用链路」与右半「在线」为何同时成立）
- FIXES 新增 9.9：把标题合并进卡片的动因、两个必须一并处理的连带问题（胶囊配色与卡片强调色解耦、动效由卡片状态类选择而非拼接标记），以及设备侧量了哪些几何值

## [v1.5.0] — 2026-09-14

本次发布修正了出口判定、IPv6 对齐与界面交互中的若干实质缺陷。根因分析与排查手法见 [FIXES.md](FIXES.md)。

### 新增

- 新增 procd 看门狗服务 `/etc/init.d/h5000m-netmode`：周期重算出口状态，覆盖 Hotplug 无法感知的场景（锁竞争期间丢失的事件、其他管理器改动默认路由、接口 proto-up 但路由消失）；稳定配置下不产生任何写入
- 后端新增 `watch` 子命令（看门狗主体）与 `iface-role <section>` 子命令（Hotplug 分类的唯一来源）
- 后端新增 `health` 子命令与可选的链路健康探测，探测目标为公共 anycast 地址而非下一跳
- UCI 新增 `watcher`、`watch_interval`、`health_check` 三个配置项
- 前端新增「仅用此出口」独立控件、「对齐出口」按钮，以及看门狗与健康探测的运行状态显示
- 新增 `tests/run_tests.sh` 与 `tests/mockbin/*`：135 项断言的确定性测试，可在设备上的 BusyBox ash 与 CI 的 dash 下运行

### 变更

- 出口判定改用 FIB 查询（`ip route get`）并用最低 metric 选路，取代只读 main 表且依赖路由 dump 顺序的旧写法
- IPv6 对齐改为单一写者（`apply_ipv6_desired`），切换时先拆除旧族默认路由再建立新族
- Hotplug 脚本不再自行判断 section 类型，改为委托后端，消除两处分类逻辑漂移导致的漏触发
- 接口通断判定改为分级（`available` / `pending` / `up`），网卡 carrier 仅作参考信号
- 所有写动作（含 `set-device-map`）纳入同一把锁串行执行
- 单击出口卡片改为「设为首选并保留备用」，不再降级为 only 模式
- 设备下拉框的未提交编辑不再被状态轮询覆盖

### 修复

- 修复策略路由（mwan3 / qmodem / VPN / daed）环境下默认出口判定错误的问题
- 修复 netifd 返回符号设备引用（如 `@2_1`）导致 IPv6 出口判定失真的问题
- 修复 IPv4 与 IPv6 可能走不同出口造成双栈分流的问题
- 修复模组 section 缺少标识字段时不触发 Hotplug 重算的问题
- 修复单击卡片即禁用备用链路导致的误触发
- 修复接口协商期间被误报为「已断开」的问题

## [v1.4.0] — 2026-08-04

### 新增

- Web 界面每张出口卡片底部增加物理接口下拉选择，支持手动指定 WAN 和 5G 模组的 eth 设备
- 后端新增 `list-devices` 子命令：列出系统可用以太网设备（eth0/eth1/...）
- 后端新增 `get-device-map` 子命令：查看当前 WAN 与 5G 的物理接口映射
- 后端新增 `set-device-map {wan|modem} <device>` 子命令：通过 UCI 持久化接口映射
- UCI 新增配置项 `h5000m_netmode.settings.wan_device` 和 `h5000m_netmode.settings.modem_device`
- 手动接口映射在状态采集时覆盖自动发现结果，未设置时回退原行为

### 变更

- LuCI 前端 `netmode.js`：移除原有的 ETH fallback 芯片选择面板，改为每张卡片内嵌下拉框
- 前端全部中文硬编码，不再依赖 LMO 翻译文件
- 界面事件模型优化：下拉框 click/mousedown 事件阻止冒泡，防止与出口卡片选择冲突

### 修复

- 修复下拉框点击冒泡导致意外触发出口选择的问题

## [v1.3.1] — 2026-08-02

### 新增

- ETH fallback 接口手动选择面板（LuCI 前端芯片式多选）
- `eth-candidates` / `eth-fallback set` / `eth-fallback get` 子命令
- `h5000m_netmode.settings.eth_fallback` UCI 持久化

### 变更

- `discover_modem_interfaces()` 重写：以接口名为准（wan/wan6/loopback/lan 归 WAN，其余默认归 5G）
- 新增 `qmodem` 物理兜底（原仅支持 MT5700M）

### 修复

- 修复非标准 5G 模组 section 名（如 `2_1`）导致 `modem_present=0` 的问题

## [v1.3.0] — 2026-07-30

### 新增

- 四种出口策略：wan_first / modem_first / wan_only / modem_only
- 卡片式 LuCI 交互界面
- IPv6 出口跟随 IPv4，防止双栈流量分裂
- daed 自动重载
- Hotplug 触发 reconcile

> AI生成
