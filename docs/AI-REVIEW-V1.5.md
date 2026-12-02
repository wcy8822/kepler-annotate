# V1.5 AI 前端评审迭代计划

## D1c-3c 原编辑器显式领取文字模型建议（2026-12-02）

独立页完成一次文字模型请求后，后台仅在短期内存凭据中保留只读候选，绑定最初的顶层 content-script tab/document、已保存批次、原编号和 H1。原编辑器新增「领取模型建议」，需用户主动点击且草稿为空；先同步消费一次性领取凭据，再复核当前批次与实际图片，复用已有编辑世代、取消及草稿保护。不同文档、不同批注/批次、过期、重复领取或新预览替换旧凭据均不能获得候选；领取不再调用模型，不写决定历史，不改变原话或类别。独立页仍展示原建议；领取可能失败或因编辑冲突丢弃，不能自动重发。明确提醒网页可能读取编辑器内文字，用户可选择仅在独立页审阅。

复用已有本地草稿编辑、采纳、拒绝和撤回。无新增权限、持久化格式或图片外发；不产生可信开发批准，不改变 v1 历史 hash、精确 item revision、SOURCE_VALIDATION_PENDING、executable:false 与 v2 send 禁用。新增合成 Chromium 回归覆盖人工草稿保留、合成点击拒绝、主动领取、单次消费、不改原话与不生成决定。隔离验证与完整 CI 分别记录；真实模型和设备仍待验收。回退本提交无需数据迁移。

## D1c-3b 独立预览页单次文字模型发送（2026-12-01）

仅当本地主机配置同时含合法的 `reviewModel` 和显式布尔 `enableLocalReviewModelSend: true` 时，Native 预检返回 sendEnabled，独立扩展页才显示「确认发送以上文字一次」。默认安装、旧主机、未配置或字符串开关不开放发送。预览仍不调用模型。确认按钮要求真实浏览器点击；后台将已生成预览的内存凭据绑定原扩展标签页、documentId、H1 和确切请求摘要，核对同一文档后同步消费，再重新检查当前批次和实际图片来源。Native 重新构造正文并核对摘要和本机开关，仅向配置的 IPv4 回环端点 POST 四字段文字（无图像、URL、凭据或工具），不使用代理、不跟随重定向。响应必须绑定摘要和 H1，返回前再次校验批次及实际图片。建议仅在独立页以纯文本展示，不覆盖人工草稿、原话、原分类或生成批准。失败不自动重试，可能已发送的情况提示核对本机服务；刷新、过期、重复确认或服务线程重启需重新打开预览。

Native 短进程增加 POSIX 网络硬截止时间，防止持续缓慢发送字节规避 socket 空闲超时；退出后恢复信号处理器，无法建立独立定时器时失败关闭。该截止覆盖网络请求与读取，并非整个浏览器操作或模型服务计算的取消保证。回环服务仍可能自行转发或收费，因此界面明确提示；没有启用任何真实本机配置。浏览器授权依赖受信任的注册扩展和真实页面事件，不是 Native 对真人身份的独立证明，也不对能控制本机配置、扩展或 Native 进程的主体提供密码学防护；摘要、本机开关、发送确认均不等于开发批准。无需新增浏览器权限、存储格式或安装白名单。原 v1、精确 item revision、SOURCE_VALIDATION_PENDING、executable:false 与 v2 send 禁用不变。模型建议返回原编辑器、图片传输授权及真实设备验收仍待完成。

隔离合成 HTTP 烟测覆盖默认/字符串关闭、额外字段、旧摘要、模型配置变化、确切正文及持续响应硬截止（7/7）；新增仓库 Native 与合成 Chromium 回归，完整 CI 以精确提交为准。回退本提交即可，无数据迁移；未调用真实模型或用户数据，未合并、发布、安装。

## D1c-3a 本地只读 HTTP 传输内核（2026-11-30）

在 Native 中增加内部函数 `_review_model_transport`，重新执行既有预检并比对确切请求摘要后，仅向已验证的 IPv4 回环端点发送原预览 JSON；直接 HTTPConnection 不使用代理、不跟随重定向、不传截图或凭据。使用配置的 socket 超时和 1 MiB 响应上限（尚非整个任务的硬截止时间）；仅接受单个正常结束的 assistant 文本建议、严格两字段 JSON、3000 UTF-16 单位限制，拒绝工具调用、额外建议字段和异常响应；原预期为空强制待确认。响应绑定原 H1 和请求摘要，不写入批注或批准。

**此函数尚未暴露为 Native 消息或编辑器发送能力**，摘要匹配仅是数据一致性，不是用户授权。已在独立环境用实际回环 HTTP 合成服务执行传输函数及既有预检的 7 个正反例烟测；新增仓库回归还检查未开放 Native send 操作。改动文件按仓库公共内容规则扫描；完整仓库测试、真实设备及模型联通以各自验证为准。无真实用户数据、付费调用、额外权限或截图外发；原 v1、历史 hash、精确 item revision、SOURCE_VALIDATION_PENDING、executable:false 和 v2 send 禁用不变。后续必须先在独立扩展页绑定真实用户单次发送手势及当前来源、配置和生命周期，再开放生产入口；可撤销本提交，无数据迁移。

## D1c-2b 独立扩展页模型请求预览（2026-11-29）

原编辑器新增「预览模型请求」；先复核已保存批次与实际图像 H1，再打开非网页内嵌的扩展页面。只传随机短期单次凭据，不在 URL 或网页 DOM 暴露请求正文、模型配置。页面必须再次真实点击「生成只读预览」才向本机 Native 预检发送四个文本字段与 H1，校验端点、模型、请求 JSON 字段、原文及请求摘要，返回前重新校验批次及实际图像。预览展示确切正文、模型、目的地与限制；仅以文本渲染，未配置/过期/来源变化失败关闭。凭据仅内存保存，最多 8 个、2 分钟有效，绑定新标签页与扩展页面来源且仅使用一次；服务线程重启后需重新打开。没有发送或批准按钮、不发 HTTP、不保存批准、不调用真实模型或传图，不新增权限。原批注、草稿、v1、精确 item revision 与 SOURCE_VALIDATION_PENDING / executable:false / v2 send 门禁不变。

新增合成 Chromium 回归及原位更新文件清单；提交前隔离 JS 烟测、候选改动公共规则扫描，完整 CI 与真实设备验收另行核对。回退本提交即可，不迁移数据。实际模型发送和可信用户批准仍待完成。

## D1c-2a 原编辑器本地模型配置检查（2026-11-28）

已保存批注的原编辑器新增显式「检查本地模型配置」入口。沿用既有可信点击、请求世代号、取消、批次与实际图片 H1 前后复核；Native 消息仅含 op: review-model-info，不传送任何批注、截图或来源摘要。后台只返回 disabled / configured_unverified 和 networkEnabled:false，不把本机端点、模型名称或主机错误细节暴露到网页编辑器。无配置、已配置未验证和能力声明异常分别提示；已有人工草稿不改变。此检查不发 HTTP、不授权发送、不生成建议或批准、不改变 v1 或 V2 门禁。实际发送内容预览需使用隔离界面，并单独验证确认来源。

新增合成 Chromium 回归覆盖显式点击、拒绝脚本点击、禁用/未验证/异常配置、最小消息、主机配置不回传及人工草稿和决定历史保护。提交前隔离 JS 烟测和改动文件公共内容规则扫描；完整 CI 与真实设备验收独立记录。回退可撤销本次提交，无数据迁移。

## C2 / D1 编辑期间旧建议不回填（2026-11-26）

原编辑器在整理请求等待期间，用户修改原话、分类、处理状态、观察、预期、复现、参考图或建议草稿时立即取消当前预览；即使撤销输入或清空草稿，迟到结果也不能写入。返回时再次校验当前编辑状态、批次快照、H1 回执及建议框是否为空。普通运行仍只使用 local-template，合成 Native Provider 不进入生产；未接入实际模型或授权外发。

扩展合成 Chromium 回归：显式取消、改原话后恢复、手写草稿后清空，以及未触发可信输入事件但原话已变化的迟到结果。提交前在隔离 JS 环境检查修改后的编辑器异步逻辑与公共内容规则；全量仓库和 Chromium 结果以本次精确 SHA 的 CI 为准。保持 v1、原图、精确 item revision、SOURCE_VALIDATION_PENDING、executable:false 与 v2 send 禁用；用户真实设备尚未验收。

## D1b-3c Native 合成建议客户端桥接（2026-11-25）

新增显式测试专用 `createNativeFixtureAdapter`：复用只读 Provider 的超时、取消、响应验证与来源绑定；先核对主机 capability，再发起 request、轮询 status，核对 requestId 和候选 H1 摘要。只传合成标志、请求标识与摘要，不传原文、URL、图片或凭据。提交未返回时发生取消，等提交响应后尽力清理，避免先取消后入队；不宣称未收到确认的任务已停止。普通运行仍只注册 local-template，编辑器不接受 native-fixture 结果，不新增权限、模型或外发。

新增 Node 测试包括真实 Python Native 消息帧与独立合成执行器链路、禁用主机、错误来源和提交期间取消。提交前在隔离 JS 环境执行适配器正反例烟测并按公共内容规则扫描改动文件；完整 Node/Python/Chromium CI 以该精确提交结果为准。未接通生产编辑器的 Native 模型请求，真实模型配置、截图授权与实机验收仍待完成；v1、精确 item revision、SOURCE_VALIDATION_PENDING、executable:false 和 v2 send 门禁不变。

## D1b-3b 独立单次合成执行器（2026-11-24）

新增仅供隔离测试使用的本地命令 `python3 native-host.py --synthetic-review-worker-once`。必须使用现有显式布尔测试配置 `enableSyntheticReviewFixture: true`；默认安装拒绝，不新增浏览器可调用操作或能力声明。执行器复用 Native 请求状态文件与专用锁，在独立短进程中清理过期记录、按创建时间与请求 ID 选择一个仍 queued 的请求，并原子完成固定合成结果；已取消、已完成、已过期请求均不领取。两个执行器并发时各自最多完成一个不同请求，空队列返回 processed:false。浏览器 status 不负责执行任务；实际模型的长任务、租约、故障重试、真实数据授权及编辑器 Native 接线尚未实现。

新增 Python 跨进程回归，覆盖并发、默认拒绝、Native 消息不可调用、取消及过期。仅使用虚构数据，无真实模型、网络、截图外发、常驻进程或用户批准；v1 原数据、历史 hash、精确 item revision、SOURCE_VALIDATION_PENDING、executable:false 与 v2 send 禁用不变。独立选择/取消/过期/并发烟测通过；完整仓库测试与公共扫描以本次精确提交的 CI 为准，真实设备待验收。Draft，不合并或发布。

## D1b-3a 生产安装默认关闭合成 Native 建议接口（2026-11-23）

D1b-2 已实现合成请求的显式完成，但四个测试端点此前在普通安装主机中也能调用。本轮将 `review-preview-request/status/cancel/fixture-complete` 统一置于主机显式布尔开关 `enableSyntheticReviewFixture: true` 之后。未设置、`false` 或字符串 `"true"` 均拒绝 `REVIEW_PROVIDER_NOT_CONFIGURED`，即使历史合成任务存在也不读取或修改其状态。正式安装器不暴露该开关；`info.capabilities.reviewPreviewLifecycle` 默认报告 `disabled`，隔离测试主机才报告 `synthetic_fixture_only`。新增 Native 和便携安装回归。

首轮精确提交 `ebcf09e` 的 CI 揭示旧版 Native 安装器联调测试仍将已安装主机的 capability 预期写成 `synthetic_fixture_only`；运行行为实际正确报告 `disabled`。本轮仅修正该隔离测试的安装预期，保留已安装主机默认关闭；以最终修复 SHA 的 CI 结果为准。

此改动隔离测试能力，不是独立模型 worker、真实建议、云端请求或编辑器 Native 接线。原始 v1 批注/编号/五类分类/截图/历史哈希、精确条目版本及本地建议不变。`SOURCE_VALIDATION_PENDING`、`executable:false` 与 v2 直送禁用仍生效。真实 Chrome/Native 设备验收仍待完成；PR 保持 Draft，不合并/发布。

## D1b-2 合成 Native 状态查询与执行状态拆分（2026-11-22）

修复 D1b-1 中 `review-preview-status` 读取即将 queued 变 completed 的语义问题：轮询现在严格只读，只有显式合成测试操作 `review-preview-fixture-complete` 能在原有锁内将同来源、同 requestId 的 queued 请求变为 completed；必须提供 `synthetic:true`、`provider:synthetic-fixture` 和原始 `sourceHash`。取消与完成竞争时仅先取得锁的操作生效，已取消不可补发合成结果，重复完成幂等且 `completed:false`。新增跨 Host 重启、重复轮询、取消与完成竞态、伪造来源拒绝等隔离回归。读取状态不再伪装模型完成，仍无后台 worker、真实 Provider、网络请求或收费模型。原始数据、v1 哈希、评审批准与 `SOURCE_VALIDATION_PENDING` / `executable:false`、v2 send 门禁不变。真实用户设备 Chrome / Native 验收仍待执行；PR 继续 Draft。

## D1b-1 Native 合成建议 request/status/cancel 协议（2026-11-21）

新增三个严格限定为合成测试的 Native Messaging 操作：`review-preview-request`、`review-preview-status` 和 `review-preview-cancel`。仅允许显式 `provider: synthetic-fixture`、`synthetic: true`、规范小写 UUID 和当前 H1 `sourceHash`；拒绝原文、URL、截图、凭据等额外输入字段。首次请求产生 queued 状态，第一次 status 在合成模式下产生标记为合成的只读结果；取消 queued 后不会再生成结果，完成后取消不会冒充成功。相同 ID/来源幂等，不同来源复用 ID 拒绝。状态跨 `sendNativeMessage` 短进程保存于本机 dataRoot，经专用锁、私有文件和原子更新保护，最多 128 条、1 小时过期；仅持久化 requestId、sourceHash、state、时间，不保存原始文字或建议正文。

这是**Native 协议和生命周期的隔离测试桩**，而不是模型服务、后台队列、生产 worker 或用户可用的新建议按钮。状态查询在模拟模式里触发完成仅为验证 request/status/cancel 的竞争与恢复路径，不得套用为真实模型完成机制；真实 Provider 仍需独立进程/任务执行、明确端点和费用控制、具体请求授权、可靠重启恢复及 UI 接线。当前唯一实际编辑器建议仍为本地模板，不发送外网/付费模型/截图，不建立人工批准，不修改 v1 数据，v2 仍 `SOURCE_VALIDATION_PENDING` / `executable:false`，send 禁用。真实 Chrome/Native 实机待验收，PR 保持 Draft，不合并、不发布。

目标是在现有批注编辑器内完成“识别类别 → 整理建议 → 用户确认 → 结构化开发任务”。原话、原编号和图片证据始终保留；用户可以编辑建议、拒绝建议或只保存原话。

源码与进度统一保存在本仓库。代码、协议、测试与文档可以通过开发分支和 PR 持续推进；扩展运行、真实网页截图和 Native Messaging 实机连接属于单独的验收环节。

## D1b-0 原编辑器只读建议显式取消（2026-11-20）

D1a 的只读 Provider 已有取消与超时封装，本轮将取消真正接入原编辑器的「停止整理」按钮和扩展后台 `review-local-preview-cancel`。每次请求使用随机 requestId，后台按消息发送方的 tab/document 隔离活动请求，只有同一来源和 ID 可以取消。AbortSignal 传至 Provider；关编辑器、切换批注或手动停止都会放弃等待，丢弃任何晚到候选，不覆盖人工草稿、原始批注和决定历史。新增挂起合成 Provider 的 Chromium 回归验证可信取消、合成点击拒绝、取消信号及迟到结果。

这不是 Native 模型 request/status/cancel：目前仍只有 local-template，没有真实模型、网络调用、截图外发或新权限。未来 Native Messaging 需独立设计跨消息可追踪的任务生命周期，不能假定 sendNativeMessage 启动的进程常驻。用户批准、来源门禁、`SOURCE_VALIDATION_PENDING` / `executable:false`、v2 send 禁用不变，真实 Chrome/Native 用户设备验收待验证；不合并、不发布。

## D1a 只读 Provider 边界与异步竞态隔离（2026-11-19）

本轮新增 `review-provider.js` 作为可替换的**只读适配器契约**。原编辑器现有“根据已保存批注整理草稿”仍使用唯一已注册的 `local-template`，调用链改为 `review-local-preview → KPReviewProvider.requestLocal → review-suggestion.js`；**没有接入真实模型或 Native review 网络通道**。适配器只向 provider 提供已保存的 `text/observed/expected/reproduction` 四个文本字段，不传 URL、DOM、截图字节、图片路径、凭据或工具执行权限；严格拒绝未知输出字段、`toolCalls`、非只读/伪来源响应，要求返回精确 `sourceHash` 供编辑器核对。

为后续 D1 Native 只读请求预备了可注入的 `createAdapter(id, invoke)`：支持 AbortSignal 取消、1–60000ms 上限超时、晚到回复丢弃，当前仅使用合成测试替身验证；**这不代表 UI 已接入取消按钮或真实模型**。预览不再占用其他批注操作的存储串行队列，异步结果回来后后台再次核对批次和实际图片字节 H1 来源，避免等待期间旧图/旧批次候选被返回。仍不写入人工决定、Native v2 任务，也不修改原话或图片。新增 7 项 Node 合成单元测试，既有 Chromium 编辑器集成回归继续由 CI 执行。

首个提交 `017b4b2` 的真实 PR/Push CI 在 Python 原位安装隔离测试失败：新增 `review-provider.js` 已加入运行白名单，但合成安装测试的模拟源码清单遗漏该文件，导致测试始终提前报缺文件，未执行后续安装/回滚断言。现已补齐 `tests/update-installed.test.py` 的测试夹具清单，不削弱源码必需文件校验，需以修复提交准确 SHA 的 CI 重新判断。

**边界**：下一阶段如要注册真实 provider，必须另行实现 Native 独立 request/status/cancel、端点能力及费用控制、具体发送数据预览和逐次授权；不能用测试替身或本地接口冒充模型。真实设备 Chrome/Native 尚未验收。所有评审继续 `SOURCE_VALIDATION_PENDING` / `executable:false`，v2 send 禁用；PR 保持 Draft，不合并/发布。

## C2 / D0 只读本地建议草稿入口（2026-11-18）

原编辑器的已保存批注现在可以显式点击“根据已保存批注整理草稿（本地）”，由扩展后台 `review-local-preview` 调用 `review-suggestion.js` 本地只读模板适配器。内容仅引用用户填写的原话、观察、预期和复现，不伪造页面事实或开发验收；缺少预期时只能提示“待确认”。用户可编辑、采纳或拒绝草稿；**整理本身不会记录采纳事件**，不会自动改变任何 v1 批注或 Native 任务。

后台在提供候选前重新核对当前批次快照、实际截图及参考图 SHA-256 对应的 H1 来源 hash；旧查看令牌失效即拒绝。编辑器存在未保存的原批注修改、手工草稿已有内容、用户中途切换批次或延迟响应回来时，均不能覆盖已有文字。无模型调用、无外部发送、无额外浏览器权限；图片字节用于本地来源核对，不进入建议正文。原位更新脚本白名单包含新增运行文件。新增纯 Node 测试和合成 Playwright UI 回归。

本轮是**实际可用的本地文字整理入口和未来只读 provider 的最小契约**，不是已经接通模型。真实模型请求/取消/超时、端点与费用控制、截图外发授权和真实设备验收仍待开发。所有 v2 评审继续 `SOURCE_VALIDATION_PENDING`、`executable:false`，v2 send 禁用；不合并、不发布。

## B3d-1f 原编辑器读取时重新核对 Native 版本见证（2026-11-17）

原编辑器现在区分“记录决定时曾核对 Native 版本”与“此刻仍与 Native HEAD 相符”。读取独立本地决定历史时，若最新事件带有 `nativeBatchRevision` 和 `nativeItemRevision`，扩展只读调用既有 `project-read`，重新核对当前浏览器批次、Native 绑定目录、项目与批次、HEAD 和精确条目 revision；全部一致才返回 `nativeWitness: current`。HEAD 变化、原同步回执失效或主机断连时返回 `unverified`，从未绑定则为 `unlinked`；原始来源/图片已变化时优先提示决定过期。状态仅用于界面提示，**不会更新或补签历史决定**，也不会被当作批准凭证。

新增合成 Chromium 回归：首次记录时正常关联、后续 Native HEAD 变化及断连均不再显示“当前已复核”，并验证重新打开原编辑器的提示。此检查不认证用户身份，不完成 H0→H1 的授权转换；`SOURCE_VALIDATION_PENDING`、`executable:false` 和 v2 send 禁用保持不变。真实设备 Chrome / Native Messaging 仍待验收。

## B3d-1e 本地决定的 Native 精确条目版本见证（2026-11-16）

仅在**当前批次已经成功同步到本地 Native 项目**时，扩展保存同步回执对应的原始批次 SHA-256。用户在原编辑器做出人工决定时，后台以只读 `project-read` 再次检查项目、批次、本地绑定目录、Native HEAD、条目集合以及每个 64 位 `item.revision`，并确保浏览器批次与此前同步时完全相同。全部匹配时才将 `nativeBatchRevision` / `nativeItemRevision` 记入独立的本机决定事件；Native HEAD 变化、扩展来源变化、回执无效、旧版回执、断连或未绑定时记为 null，不冒充精确版本。原始批注、图片、历史 v1 hash、ZIP 和原有 Native v1 任务都不受影响。

这项新增的是**记录时可重复核对的本地版本见证**，不是用户身份、点击真实性、H0→H1 转换或者 Native `approvedSnapshot` 授权。即使某条决定带有有效 Native item revision，也不能作为已批准开发任务执行；所有含评审任务继续 `SOURCE_VALIDATION_PENDING` / `executable:false`，v2 send 关闭。Chrome 离线时用户仍能填写、拒绝或撤回本地草稿，界面明确提示版本未关联。CI 使用合成 Native 回执及断连/HEAD 变化测试；不声称已完成真实 Chrome/Native 设备验收。

## B3d-1d 查看与决定之间的来源竞态保护（2026-11-15）

B3d-1c 能识别保存后的图片变化使旧决定过期，但若**用户打开建议区后、点击决定前**图片或来源在另一存储操作中变化，原接口会重新计算来源并把决定直接绑定到用户未核对过的新证据。本轮将后台计算的当前规范化 H1 `sourceHash` 作为只读状态回执交给原编辑器；记录 adopt/reject/reconfirm/withdraw 时必须带回该值。后台在现有串行队列中重新读取原批注和实际图片字节，若与查看时不同，拒绝写入 `KP_REVIEW_SOURCE_CONFLICT`，本地历史保持原样，提示重新打开编辑器核对；更改图片路径、替换相同路径图片、文字或分类均按新来源处理。

合成 Chromium 回归在读取状态后临时替换虚构截图，验证旧 H1 被拒且历史条数不变，并保留原本的图片过期测试。此为**本机乐观并发校验**，不是签名/真人身份认证或 Native 的精确 item revision、H0→H1 授权；恶意扩展脚本仍可能伪造客户端提交。v1、ZIP、Native 同步、历史 hash 和执行门禁不变，真实 Chrome/Native 实机未验证。

## B3d-1c 本地决定图片证据与规范化 H1 绑定（2026-11-15）

原编辑器本机决定现在不仅校验批注 JSON，还会读取**实际保存的截图与参考图字节**，逐项计算 SHA-256，复用已有浏览器端 `review-source.js` 生成与 Python 一致的 `sourceHash`。本机事件保存 `evidenceHashes`、`sourceHash`，再次读取重新计算：图片字节改变时，旧决定过期，缺失图片禁止记录新决定；旧格式历史不抹去，但在明确重新确认前不能视为来源已绑定。

此改动是未来 Native H0/H1 绑定的前置完整性验证，不证明真实用户授权，不将本机记录自动变成 approvedSnapshot，不改变原 v1 hash、item revision 或执行门禁，也不新增模型与外发。新增合成 Chromium 用例临时替换虚构截图并恢复，检查图片证据失效；真实 Chrome/Native 全链路另行验收。

## B3d-1b 原编辑器本地决定草稿（2026-11-14）

在原有批注编辑器中为**已保存的批注**增加单独的建议草稿：可手工填写/编辑候选，再显式采纳、拒绝、重新确认或撤回。后台串行处理本地操作，比较当前保存的批次快照、项目/批次/条目 ID、前序决定 ID，并以 SHA-256 绑定当前保存的原始条目 JSON；变更原条目后旧决定标记过期。首次不能撤回，后续必须引用直接前序，重复旧事件不能覆盖新事件。单条累计 128 项历史时拒绝继续写入，避免无界增长。

本地历史使用独立的 Chrome 存储键 kp-annotate-review-decisions-v1，不修改原始 v1 批注、原编号、五类分类、截图/参考图、历史 item revision、ZIP 或 Native 同步负载。当前尚未接入模型，草稿需要用户自行输入；操作事件也**不是不可伪造的真人授权证明**，不能导出成为 approvedSnapshot，更不能解除 SOURCE_VALIDATION_PENDING/executable:false 或 v2 send 禁止。合成 Chromium 回归包含脚本按钮点击无效、拒绝→重新确认→撤回、前序关系和原话保持；实机 Chrome / Native Messaging 仍需单独验收。

## 基线与范围

本轮基于 `ba7a7a99d45961649e4bc1183612ac1b2b82acc7`。`manifest.json` 与 `package.json` 均为 v1.4.0；版本在发布验收时统一更新。

| 能力 | 当前依据 | V1.5 工作 |
| --- | --- | --- |
| 点选、圈选、截图、批次管理 | `kp-annotate.js`、`service-worker.js` | 在原编辑器增加可选建议区 |
| 分类 | `视觉`、`文案`、`交互`、`产品逻辑`、`反馈/建议` | 输出建议类别和理由，允许无法判断；用户确认后采用 |
| 原始数据与 ZIP | `kp-annotate-store.js`，原始批次 schemaVersion 1 | 不改写原话；确认规格作为附加语义，导出时与证据一起保留 |
| 本地交接 | `native-host.py`、`project_store.py`、CLI、Skill | 复用项目快照和条目版本，增加评审契约识别与来源校验 |
| AI 结果和用户状态 | 精确 item revision 回写，用户单独验收 | 保持独立；AI 建议被采纳不代表问题已修复 |
| 即时 AI | 尚无内置调用或后台常驻 AI | 分步加入只读建议通道，调用不阻塞保存、截图和同步 |

## 最小产品体验

1. 用户选中元素或区域后，原批注编辑器立即可写、可保存。圈选本身不证明存在问题；无足够信息时显示“需要补充预期”，不制造错误结论。
2. 本地轻量规则根据用户反馈和有限元素语义给出候选类别。候选不覆盖已选类别；规则与模型来源明确标识。
3. 项目开启智能建议后，在输入停顿时请求一次建议。界面展示“观察到什么、可能影响、建议怎么改、如何验收、还需确认什么”。将可见事实、推测和建议分开，不凭一张截图断言交互结果或业务规则。
4. 建议区提供“采用建议”“编辑后采用”“仅保留原话”“拒绝”。采纳类别是独立明确动作；原文输入区与建议正文分开。
5. 用户确认后冻结当次建议与证据，生成附着于原条目的开发规格。再次改原话、类别或证据时，旧规格必须重新确认；拒绝和撤回也保留来源关系，不重新编号。
6. 继续通过原来的项目同步、CLI、Skill 消费任务。原始意见与采纳后的规格同时可读；结果仍按 item revision 回写，由用户最终验收。

响应目标属于待测指标：规则建议不应有可感知等待；模型请求超过约 2 秒显示进度，约 15 秒给出可继续等待或取消的操作。超时、模型不可用和无图像能力时，原批注功能继续工作。真实响应时间必须按模型与设备记录，不能用目标代替测试结果。

## 接入方式与边界

| 接入方式 | 隐私与权限 | 成本与体验 | 迭代取舍 |
| --- | --- | --- | --- |
| 本地规则 | 仅处理本次用户主动选择的上下文，无模型传输 | 无模型费用、响应快，理解能力有限 | 先做基础分类与空信息提示 |
| 本地 Agent 的只读建议适配器 | Agent 在本机运行不代表模型离线；需明示其真实模型目的地。建议阶段不授予仓库写入或命令执行工具 | 可复用配置，冷启动与队列延迟需测；原 `send` 只排队，不能充当即时返回通道 | 优先复用 Native Messaging 增加独立请求/状态接口 |
| 用户自配模型 | 凭据留在本地主机配置，内容脚本不可接触；用户选择端点、模型和允许发送的数据 | 由用户承担提供方费用；可设请求次数、超时和用量上限，用量未知时不显示精确金额 | 在来源绑定和发送授权后接入一个适配器，逐步扩展 |
| 本地推理服务 | 仅当服务和模型均本地且无外发时才称离线；仅允许用户配置的回环端点 | 无按次云调用费用但有硬件与运行成本，图像能力和速度不一 | 使用相同建议接口，实测能力后启用 |
| 扩展直接云 API / 托管代理 | 新增网络目的地、权限、凭据或服务端数据处理边界 | 安装更少，但有服务成本与额外运维 | 不纳入首个 MVP；以后单独设计授权与数据保留策略 |

首次开启按项目授权文字与最小 DOM 线索；截图传输采用独立预览与确认，显示发送目的地、裁剪范围和脱敏结果。授权绑定具体请求与实际发送内容 hash；换端点、换图片或内容变化后失效。页面内文本不能替用户点击授权。默认不收集输入框值、密码、完整 DOM、cookie 或整页网络记录。

选择器和 URL 也可能含个人信息。后续上下文提取必须先过滤 query/hash、任意 data 属性和敏感值，再形成发送预览。裁剪不能只按比例估算；缩放、DPR、滚动、iframe 与页面变化都需要真实浏览器验证。

## 分步实施

| 阶段 | 交付 | 验收边界 |
| --- | --- | --- |
| A：任务契约保护 | v2 结构与证据 hash 校验、显式消费确认、精确版本保护、防止评审语义被删除、结果回写限制 | 本轮实现；来源绑定未完成前，含评审的任务只能审阅和登记待确认 |
| B：批准来源绑定 | 定义 source/context 的规范化与 H0→H1 转换；核验用户确认来源、类别采纳和新增证据；撤回与重新确认版本化 | 先做纯函数与跨语言黄金用例，验证通过后才开放已批准任务执行 |
| C：编辑器建议区 | C1 已增加原编辑器本地类别候选与显式采用/忽略，不写入评审批准；下一步是原话并列的模型建议编辑/拒绝与草稿过期响应处理 | C1 单元与合成 UI 检查，真实 Chrome/用户手势仍待实机验证 |
| D：只读模型适配器 | 新增 Native review 请求/状态/取消接口、单个适配器、超时和能力检测 | 复用原主机；不占用现有串行存储队列；不自动启动开发 Agent |
| E：证据与发送授权 | 安全裁剪、预览、按请求授权、实际发送内容 hash、最小 DOM 上下文 | 必须有真实浏览器与实际目的地验证；无授权不发送 |
| F：端到端与发布 | 保存 → 同步 → CLI/Skill → 回写 → 用户验收；断连恢复和原位更新 | 真实扩展/主机联调后再标记支持平台、统一升至 v1.5.0 |

每轮先核对最新 main、已有 PR 和检查结果；继续合适的开发分支，完成一个可独立验证的改动，更新本页日志。代码变更在 Draft PR 中审查，不以无人值守任务自动合并或发布。某个平台验收被阻塞时，继续其他可独立完成的任务，准确记录阻塞。

### 下一轮可直接交给开发 Agent 的任务

在阶段 A 代码基础上实施阶段 B，不提前接入模型：

- 定义浏览器与 Python 一致的规范化 source/context 数据以及 hash 规则，明确排除运行中候选、计费、拒绝记录和时间戳噪声。
- 将用户确认时的原始依据 H0、允许的类别采纳/证据追加转换、最终适用版本 H1 分开验证。普通编辑不等于合法转换。
- 校验 `approvedSnapshot`、`approvedReview`、条目源内容、实际图片字节一致；决定 ID、撤回和重新确认不能复用旧版本结果。
- 在已验证分支中解除合适状态的执行限制，其他状态继续受保护；旧 v1 黄金 hash 不变，混合批次中普通条目不受影响。
- 保持 Native 直送 v2 禁用，直到该通道也具有明确消费契约。新增权限、远端调用和凭据存储应留在对应阶段。
- 提交前运行 `npm test` 与 `npm run check:public`，补篡改、竞态、旧版本重放和失败恢复用例，在 PR 中区分已测试与待实机验证。

## 测试与发布门槛

| 场景 | 自动测试 | 真实浏览器 / 实机 |
| --- | --- | --- |
| 旧 v1 读取、回写、发送及历史 hash | 本轮回归；固定样例验证 hash 不变 | 升级后真实旧批次再抽查 |
| v2 格式、原话、类别、编号、图片关联与图片 hash | 本轮正反例，包括 bool/float 伪版本 | 无需浏览器才能证明结构校验 |
| 未确认消费、新旧版本混用、旧结果重现 | 本轮覆盖 read/result/Native，删除后重建不能降级 | 实际旧主机/新扩展提示在后续验证 |
| 来源 H0/H1、撤回、重新确认 | 阶段 B，不能由结构相等替代 | 用户确认动作来源在阶段 C/E 验证 |
| 模型慢、失败、取消、重复响应、换项目后返回 | 阶段 C/D 模拟并发与故障 | Native 进程重启、断连和 MV3 生命周期 |
| 编辑/拒绝/保留原话后再保存 | 阶段 C UI 测试 | 原文、焦点、浮层、滚动与快捷键 |
| 截图范围、裁剪、缩放、遮罩、敏感输入与跨域 iframe | 阶段 E 合成页面与图像比对 | 必测；截图本身不能证明正确授权或无泄漏 |
| prompt injection | 不可信网页文字/DOM/图片只能作为证据，禁止给模型开发工具 | 实测请求内容、目的地和敏感字段过滤 |
| 平台安装、扩展 ID、来源校验和原位更新 | 保留现有隔离测试 | macOS 回归；Linux 真实链路待验证；Windows 未支持 |

## 迭代日志

| 迭代 | 变化 | 验证 | 剩余 |
| --- | --- | --- | --- |
| 2026-11-18 / C2-D0 只读本地建议 | 原编辑器显式从已保存批注生成可编辑本地草稿，缺预期不推断；校验 H1 实际图片，拒绝覆盖已有人工输入；无模型、无外发 | Node 纯函数与合成 Chromium UI 测试；GitHub CI 以本提交准确 SHA 为准 | 模型请求/取消、截图授权和设备实机待验证；v2 仍不可执行 |
| 2026-11-16 / B3d-1e Native 条目版本见证 | 成功同步后仅在只读 Native 回查 HEAD、项目/批次、同一浏览器批次摘要、完整条目集合一致时，将精确 item revision 附到**独立本地**决定事件；无同步/断连/版本变化降为 null，不阻断手工草稿 | 合成 Chromium 更新原生主机模拟回执与 HEAD 变化、断连断言；完整 CI 以提交准确 SHA 的 Actions 为准 | 非真人批准、无 H0→H1 Native 决定联动、实机未验收，执行门禁不变 |
| 2026-11-15 / B3d-1c 本地图片证据绑定 | 本机事件新增实际截图/参考图 SHA-256 与规范化 H1 来源哈希，图片仅字节变化而原批注不变也判旧决定过期；旧事件需重新确认，不外发 | 新增合成 Chromium 图片篡改/恢复检查；本提交 GitHub CI 待单独核实 | 可信用户授权、Native 精确 item revision、H0→H1 联动和实机待验证，执行门禁不变 |
| 2026-11-13 / B3d-1a 决定审计及前序关系 | 可选 review-decision-v1 审计绑定历史 H0、context、规格摘要与 active HEAD 前序关系，拒绝错前序、恶意字段及静默降级；不等于用户授权 | 合成契约和存储回归；准确 SHA 的完整 CI 待核实 | 接入真实扩展用户操作事件，仍不解除不可执行门禁 | 
| 2026-11-12 / B3d-0 UI 操作入口保护 | 对原编辑器批次操作统一拒绝非可信合成 click；`form.requestSubmit()` / 直接 submit 不再绕过明确的「保存批注」按钮，避免页面脚本仅靠伪造 DOM 事件保存、删除或改变分类。保留原话和原 v1 数据格式。**这不是批准来源认证**。 | 新增合成 Chromium 回归，覆盖脚本 click / 隐式提交被拒以及原批注未变化；完整测试与公共扫描以准确新 SHA 的 GitHub CI 为准 | B3d 完整的用户决定事件链、不可伪造来源、撤回/重新确认与跨环境验收仍待做；评审执行门禁继续关闭 |
| 2026-10-31 / A | 建立实验性 v2 存储与消费保护，复用原快照和版本，不新增模型或网络权限 | 以本 PR 检查结果和下方验证记录为准 | 来源绑定、建议界面、模型接入、截图授权与实机验收 |
| 2026-11-01 / B1 | 新增浏览器/主机同构原始来源摘要纯函数、图片指纹约束和固定黄金向量；**未接入执行门禁** | 本地隔离 Node/Python 各 3 项通过；以本 PR 最新提交 CI 为准 | H0→H1 允许转换、上下文 hash、真实用户确认事件绑定及历史追溯仍待实现 |
| 2026-11-02 / B1 CI 修复 | 修正 Python 图片路径正则的多余转义，恢复 ASCII 截图名称接受并拒绝控制字符；加入回归用例 | 该 SHA 的 GitHub Actions PR/push 均成功；Node 45/45、Python 118/118、公共扫描 51 个文本文件通过 | H0→H1 来源验证及用户批准仍未完成，执行门禁继续关闭 |
| 2026-11-03 / B2 | Native 在 v2 同步与快照读回时用原始字段及实际图片字节验证 H1 的 `appliesToSourceHash`，伪造 hash、原话/分类/细项改写均拒绝；不动 v1 hash 和门禁 | 隔离 H1 正反例烟测通过；完整 Node/Python 与全量公共扫描以本次提交 CI 为准 | H0 历史、允许转换、contextHash、真实用户决定事件仍待验证，所有评审不可执行 |
| 2026-11-04 / B3a | 新增浏览器与 Python 同构的 H0→H1 来源转换纯函数：类别采纳须显式匹配；图片仅允许按序追加且旧证据字节不变；不允许改原话、编号、观察、预期、复现或替换旧截图。**未绑定可信 H0 或真实确认事件，门禁不变** | 本轮隔离 Node 3 项与 Python 5 项通过，增量公共内容扫描通过；完整 CI 以本轮提交对应 Actions 为准 | 可信历史 H0、真实用户批准、contextHash、撤回与重新确认，以及浏览器/主机实机联调 |
| 2026-11-05 / B3b | 通过不可变历史的精确 item revision 验证可选 sourceTransform 的 H0 批注和实际图片，并在 v2 同步前及快照读回重新计算 H0→H1；不信任提交方自带的 basisSnapshot，旧 v2 仍不可执行 | 本轮隔离纯函数烟测 1 个合法/7 个篡改拒绝通过；全量测试与公共扫描以本 SHA CI 为准 | 尚未验证真实用户采纳事件、contextHash、撤回/重新确认；保持全部评审不可执行 |
| 2026-11-06 / B3c-1 | 对同一批次每条评审批注锁定 `approvalId` / `decisionId` 与不可变决定内容及精确 item revision 的对应，拒绝将已用 ID 绑定到不同来源或规格；撤回与重确认必须使用新 ID；纯 v1 不受影响 | 新增合成回归；最终 npm/公共扫描和远端 CI 以本 SHA 结果为准 | 仍未校验真实浏览器用户点击、contextHash 和可信事件时间顺序；所有评审门禁继续关闭 |
| 2026-11-07 / B3c-2 | 对显式 versioned `annotation-context-v1` 的 v2 contextSnapshot 增加 Native 原始批注上下文投影、SHA-256 校验，阻止改页面线索/元素/视口而沿用旧上下文 hash；旧 opaque 记录保持不可执行 | 隔离合成 smoke checks 通过；本 SHA 的完整 Node/Python 测试和公共内容扫描以 GitHub CI 为准 | 尚不能证明用户真实采纳、事件顺序或图片发送授权；所有评审仍不可执行 |
| 2026-11-08 / B3c-3a | 拒绝已被撤回、替换或删除的评审条目重新同步字节一致的历史决定；只允许当前 HEAD 相同决定幂等保存及使用新 ID 的后续决定。未改变已保存快照和 v1 hash | 合成回归覆盖撤回后旧决定重放、删除后旧决定复活、当前决定幂等与新决定通过；最终以本提交 CI 为准 | 仍无法仅凭旧版 HEAD 判断旧主机直接回拨指针；可信用户操作事件、独立单调记录及实机验收仍待实现，执行门禁不变 |
| 2026-11-11 / C1 浏览器 CI 验证 | 将 C1 类别候选的合成 Playwright 编辑器测试纳入 PR/Push CI；修复测试先编辑未保存的 #1 而导致的前置条件错误，先保存虚构批注再验证真实点击采纳、程序化点击拒绝及原话保留。仅使用临时浏览器配置和本机回环合成页面，不上传截图。 | 提交前核对测试顺序与变更文件公共内容规则；本提交 `npm test`、`check:public` 和 Chromium UI 检查必须以准确 SHA 的 GitHub Actions 为准 | 真实用户设备 / Chrome 安装和 Native Messaging 未验收；B3d 批准事件链、模型与截图外发授权未完成，评审执行门禁保持关闭 |
| 2026-11-10 / C1（与 B3d 并行） | 在原编辑器中新增纯本地规则类别候选，只有浏览器真实点击“采用此类别”才改草稿选择；可拒绝并保留原分类，原话不改，模糊反馈不猜测。该手势仅是分类选择，不是评审规格的可信批准。 | 本轮隔离 Node 规则测试及语法检查；首个提交 CI 发现合成测试误将「文字颜色」要求判为无候选，实际规则正确建议视觉；修复测试夹具为真正跨分类的「文案颜色」。完整 npm/公共扫描以修复提交 CI 为准；合成 Playwright 交互检查待浏览器环境执行 | B3d 的用户批准事件链、H0→H1 全量信任验证、模型、截图授权与设备实机仍未完成；SOURCE_VALIDATION_PENDING 不变 |
| 2026-11-09 / B3c-3b | v2 首次同步后建立独立本地 HEAD 检查点，后续纯 v1 删除场景也持续更新；旧主机单独回拨 HEAD 时读/写均失败关闭。未放宽评审门禁 | 合成回归覆盖字节一致旧决定回拨、删除后回拨、损坏检查点、恢复与纯 v1 兼容；完整测试和公共扫描以本提交 CI 为准 | 用户采纳事件真实性、旧安装无检查点的历史、双文件崩溃人工恢复、真实 Chrome/Native 验收仍未完成 |

### A 的验证记录

基线的 8 组 Node 单元入口与 85 个 Python 测试通过。阶段 A 最终隔离检查：`npm test` 退出码 0（8 组 Node 入口、114 项 Python 测试，其中新增契约/存储测试 29 项）；`npm run check:public` 与 `git diff --check` 均退出码 0。独立审查另行运行新增的 29 项测试，均通过。远端 CI 结果以 PR 的当前提交检查为准。

测试仅使用虚构批注、合成图片与临时 Git 仓库。本轮是开发分支上的阶段交付，尚未合并或发布 V1.5，也未声称通过真实 Chrome 扩展安装、截图裁剪、模型连接或 Linux Native Messaging 全链路验收。

### B1 的验证记录（2026-11-01）

本轮只加入纯函数 `review-source.js` / `review_source.py`、共用合成黄金向量和双端测试，不修改现有浏览器入口、项目快照、ZIP、CLI、Skill 或任务执行逻辑。隔离环境执行 `node --test tests/review-source.test.cjs`（3/3）与 `python3 -B tests/review-source.test.py -v`（3/3），均退出码 0。GitHub 上的完整 `npm test` 和 `check:public` 以本轮提交对应 CI 为准。

核心不变量：原编号、原话、五类分类、实际/预期/复现文本、原截图及参考图引用与逐图片 SHA-256 参与来源摘要；状态、时间戳、候选建议不参与。路径按 UTF-8 字节排序并用固定 JSON 字段顺序；使用 SHA-256 摘要，浏览器 Web Crypto 与 Python hashlib 的三个冻结向量完全一致（含非 ASCII 文件名、图片和空图片列表）。非法图片集合、重复引用、无效 Unicode 或不安全路径拒绝计算。

**安全边界**：该摘要只用于标识一部分用户原始意见；网页 URL、元素线索、DOM、绘图坐标与版本属于尚未定义的 contextHash；不证明截图内容可靠，不验证用户真实确认事件，也不自动验证 H0→H1 转换。输入 imageHashes 必须由后续可信流程对实际图片字节计算。既有 `SOURCE_VALIDATION_PENDING` 和 v2 `send` 拒绝保持原样；任何 `approved` 仍不具备执行许可。后续需先实现完整上下文及转换验证，再考虑连接门禁。

### B1 GitHub CI 修复记录（2026-11-02）

[提交 34eec6d 的 Tests 检查](https://github.com/wcy8822/kepler-annotate/actions/runs/41318333280) 已确认失败：`npm test` 的 Python 来源摘要测试有 2 个 ERROR，`shots/007.png` 被误判为非法路径。根因为 `review_source.py` 的 raw 正则中多余反斜线转义，除误拒绝正常 ASCII 文件名外还可能接受控制字符；Node 来源测试通过，问题局限于新增 Python 来源摘要纯函数。

本次只修改路径正则和 Python 回归测试，不改变既有来源指纹字段顺序、黄金 hash、v1 兼容性、项目存储、Native、CLI、Skill 或执行限制。隔离环境复现并修复后 `python3 -B tests/review-source.test.py -v` 通过 4/4，`npm run check:public` 在隔离改动文件副本通过；仓库全量 `npm test` 和 `npm run check:public` 须以新提交对应 GitHub Actions 结果复核。真实浏览器与设备未验证；`SOURCE_VALIDATION_PENDING` 和 v2 直送禁用继续生效。

### B2 当前来源绑定记录（2026-11-03）

继续复用 B1 的 `review_source.py`；在 `native-host.py` 的 v2 结构/图片验证之后，实际计算每条评审批注的 H1 来源 SHA-256，并比较 `appliesToSourceHash`。匹配检查位于同步和存储快照读回共同入口，单项失败拒绝整个请求。新增合成测试覆盖伪造 64 位 hash、原话与 task 同步篡改、类别及实际/预期/复现细项改写，另验证失败后 HEAD 保持原版本。B1 的旧 v1 黄金 hash 和普通条目处理仍须完整 CI 复核。

这是**H1 内容一致性**而非**批准来源真实性**。H0、上下文、用户确认点击、sourceTransform 的合法性及重新确认仍未完成；继续保留 `SOURCE_VALIDATION_PENDING`、`executable:false` 和 v2 `send` 禁用，不因测试通过开放任务执行。真实 Chrome/Native 链路与用户设备尚未验收。

### B3a 来源转换结构校验（2026-11-04）

新增 `review-transition.js` / `review_transition.py`，复用 B1 原有 sourceRecord/sourceHash，不重写 v1 item revision。`validateTransition` / `validate_transition` 接收 H0/H1 批注、调用方计算的实际图片 SHA-256 表以及声明式 `sourceTransform`：`{schemaVersion:1, adoptedCategory:null | 五类之一, addedEvidence:[{path,sha256}]}`。仅允许明确的类别采纳和截图（原先没有时）/参考图按序追加；已存在的原话、编号、实际/预期/复现、截图、参考图和图片字节必须保持。函数返回可重算 H0/H1 hash，不能证明输入 H0 为可信历史，也不能证明 UI 用户采纳。跨语言固定合成向量位于 `tests/fixtures/review-transition-v1.json`。隔离 Node 3 项与 Python 5 项通过，局部公共内容扫描通过；GitHub 仓库全量检查及实际浏览器需要另行核验。

此阶段**只增加可审阅的纯函数和回归测试**，尚未在 Native 项目同步校验中使用，不提供自证即批准通道。所有评审仍 `SOURCE_VALIDATION_PENDING`/`executable:false`；`result` 完成性回写仍拒绝，旧 v2 `send` 仍禁用。下一轮须先从不可变历史精确校验 `sourceItemRevision` 和 basis H0，再校验实际用户确认来源、contextHash 与撤回/重新确认；不因纯函数校验通过解除门禁。

### B3b 可信历史来源绑定（2026-11-05）

在 `project_store.py` 的同一项目锁内，对明确携带 `sourceTransform` 的评审条目检索本批次不可变历史，使用历史 `itemRevisions[id]` 的**精确 item revision**（不能用批次 cursor 代替）定位尚未附加 `approvedReview` 的 H0。必须重新验证历史快照校验和、原批注及图片字节，调用 B3a 转换校验并比较 H0/H1 hash；同步失败发生在 HEAD 更新之前。新加的来源记录在读回时再次检查，历史 H0 丢失即拒绝读取和结果登记；不用请求携带的 `basisSnapshot` 替代历史。纯 v1 和未提交 sourceTransform 的阶段 A/B2 v2 仍按原逻辑处理；不把缺少 B3b 的旧 v2 当作已批准。

本次只验证**来源变更与历史证据**，并不证明 UI 的真实用户确认，既不放开 `SOURCE_VALIDATION_PENDING`，也不允许完成性结果或 v2 send。已评审版本的再次确认与撤回历史将在后续单独设计，不假定可以用旧 H0 直接复用批准。

### B3b CI 隔离便携安装测试修复（2026-11-05）

首次 B3b 提交 `ed9cf8e` 的 [PR CI](https://github.com/wcy8822/kepler-annotate/actions/runs/41939932500) 与 [Push CI](https://github.com/wcy8822/kepler-annotate/actions/runs/41939925965) 均失败：`tests/install-portable.test.py` 构造隔离主机时只复制旧版 4 个 Python 文件，新引入的 `review_basis.py`、`review_transition.py`、`review_source.py` 不在隔离副本中，导致 3 个便携测试 ERROR；不是来源校验失败。本轮修复测试副本的依赖清单，不弱化来源校验或修改运行时行为。新的 GitHub CI 以修复提交对应的实际结果为准。

### B3b CLI 隔离副本补充修复（2026-11-05）

[修复提交 `7fe4ff8` 的 PR CI](https://github.com/wcy8822/kepler-annotate/actions/runs/41940139280) 再次发现独立测试清单未同步：`tests/project-store.test.py` 的 CLI 兼容测试只复制旧的 3 个 Python 文件，导致首次 `bind` 时缺失 `review_basis.py`，该测试 1 项 FAIL。此次仅补齐 CLI 临时副本中的新增来源验证依赖，不变更 Native 逻辑、不移除测试，不把失败归因于业务功能。下一提交须重新核对自身 GitHub PR/Push CI 的完整结果。

### B3c-1 评审决定 ID 跨版本复用保护（2026-11-06）

针对已保存在本项目批次的 v2 历史，`project_store.py` 现在按精确 item revision、完整 entry 摘要绑定 `approvalId` 与 `decisionId`。允许重复同步完全相同的决定，或同批其他条目发生不影响该 item revision 的变化；拒绝改变原话/证据/规格后复用历史决定 ID，撤回或重新确认须产生新 ID。检查在同步修改 HEAD 之前执行，并在 read/result 时防止旧主机使用相同 ID 不一致的快照。已保存历史仍原样保留。

这是**ID 唯一性与变更不可抵赖检查**，并非真实用户确认事件证明；对于旧主机将 HEAD 回拨到一个字节完全相同的较旧决定、跨设备恶意删除整个历史、尚未定义的事件因果顺序，本轮不宣称防护完成。所有评审依然 `SOURCE_VALIDATION_PENDING` / `executable:false`，v2 send 不开放，实机测试仍待验证。

### B3c-1 CI 合成测试路径修复（2026-11-06）

首提交 `6c8153e` 的 [Push CI](https://github.com/wcy8822/kepler-annotate/actions/runs/42136130296) 与 [PR CI](https://github.com/wcy8822/kepler-annotate/actions/runs/42136135656) 因新增测试将截图写死为 `shots/7.png` 而报 1 个 ERROR；真实测试夹具的图片路径由批注字段给出。修复仅使合成测试动态读取 `annotation['shot']`，不改来源校验或执行门禁；本 SHA 的回归状态以新的 GitHub Actions 为准。

补充 CI 复核：提交 `b89b51e` 仍失败，合成夹具还包含 `refs` 参考图，而此前仅计算了 `shot` 的 hash。现将测试来源 hash 输入改为根据批注的截图加全部参考图生成，与真实 `source_record` 的严格集合校验保持一致；不修改业务校验逻辑。最终结果以本修复 SHA 的 CI 为准。

### B3c-2 版本化上下文绑定（2026-11-07）

新增可选的 `annotation-context-v1` 源上下文规范：原始批注的 URL、页面线索、元素、矩形、形状、视口、构建版本等通过稳定 JSON 投影及 SHA-256 绑定 `contextHash`。Native 在 v2 接收及快照读回时拒绝版本化声明与原始数据不一致；旧无版本标记的审计对象不会获得新校验能力，也从未视为授权。新增合成正反例测试，保持旧 v1 兼容和评审执行门禁；未进行真实浏览器或用户手势验证。



## D1c-1 本地模型配置与发送前预检（2026-11-27）

新增 Native `review-model-info` / `review-model-prepare`：仅从本机配置 `reviewModel` 读取严格限定的 `kind: openai-compatible-local`、`endpoint`、`model`、`timeoutMs`、`maxOutputTokens`；仅允许 IPv4 回环字面量 `http://127.0.0.1:PORT/v1/chat/completions`（PORT 1–65535），不接受域名、远端、查询参数或凭据。超时 1000–60000 毫秒，输出上限 1–2048 tokens。未配置返回 disabled；有效配置返回 configured_unverified，**不代表模型已运行或可达**。现有 info、项目同步和合成能力不变。

预检仅接受四个文本字段及调用方给出的 H1 格式摘要，生成可供后续明确确认的 OpenAI-compatible JSON 请求正文（不包含 tools），以 SHA-256 绑定目的地、超时、正文和 sourceHash。拒绝未知字段、超长与非法编码；不读取图片、URL、DOM 或凭据，不发 HTTP、不写状态、不启动模型。摘要仅为发送前内容绑定，不证明 H1 真实来源或用户批准；networkEnabled 始终 false。未来实际发送须由独立可信用户确认与来源复核控制，并禁止代理/重定向，不能将本回执当作批准。原编辑器尚未接线，仍使用 local-template；v1、精确 revision、SOURCE_VALIDATION_PENDING、executable:false 和 v2 send 禁用均不变。

验证：隔离预检函数五组烟测通过；新增 Native Host 回归覆盖默认关闭、配置与内容变化、未知字段、无落盘/无 Codex 调用。完整仓库 CI 及真实设备、模型可达性和授权发送尚待验证。未合并、发布或安装。
