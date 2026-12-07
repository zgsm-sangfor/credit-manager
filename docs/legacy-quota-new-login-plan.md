# 基于 `v1.3.29` 适配新版统一登录与老版 `quota-manager` 实施计划

> **状态**：待评审 / 待实施  
> **目标基线**：`costrict-credit-manager` tag `v1.3.29`（新分支如 `feat/v1.3.29-new-login`）  
> **适用目标**：在**不引入 Credits 充值下线（`v1.3.31`～`v1.3.32`）**与**不引入 v5 `subject_id` 配额文案（`v1.3.35`）**的前提下，使前端完整接入 `loginservice` 统一登录与共享 `zgsmAdminToken` Cookie，并与老版 `quota-manager (v4.x.x)` + `costrict-oidc (v1.2.17 + Hook)` 稳定配合。

---

## 一、背景与分支选型结论

### 1.1 为什么不能直接用现有 tag
- **不能直接用 `v1.3.29`**：虽然不含充值下线，但登录入口仍跳老 `/oidc-auth/api/v1/manager/login`，且认证与首页强依赖 `/oidc-auth/api/v1/manager/userinfo` 和 `/invite-code`（在 `costrict-oidc v1.2.17 + Hook` 下因无 `access_token_hash` 会全部报错导致无法登录）。
- **不能直接用 `v1.3.33` / `v1.3.34`**：已包含 `v1.3.31`～`v1.3.32` 的 Credits 充值下线功能（`useCreditsServiceCutoff.ts` 硬编码截止时间 `2026-09-23T23:59:00+08:00`），上线后会直接隐藏活动菜单、禁用充值购买入口并弹出下线公告。
- **不能直接用 `v1.3.35`**：除上述充值下线外，还将 `universal_id` 划了删除线并引导用户使用 `usr_*`（`receiver_subject_id`）进行配额转赠，会误导老版 `quota-manager v4.x.x` 用户。

### 1.2 为什么以 `v1.3.29`（而非 `v1.3.26`）为基线
- `v1.3.29` **不含**维护公告（`v1.3.30`）与充值下线（`v1.3.31`～`v1.3.32`）；
- `v1.3.29` **已包含**两项新登录必备/配套改动：
  1. 跨父域清理 `zgsmAdminToken` Cookie（`src/utils/token.ts`，解决退出登录清不掉共享 Cookie 的问题）；
  2. 移除新登录架构下已废弃的“账号绑定”引导与页面逻辑；
  3. 开发环境 `vite.config.ts` 代理环境变量化 + Credits 显示精度修复（`v1.3.27`）。
- 在 `v1.3.29` 上只需 cherry-pick **2 个核心提交（+ 1 个强烈推荐的时区修复提交）**，文件重叠极少。

---

## 二、精确 Commit 选取与排除清单

### 2.1 需要合入的 Commit（按顺序 cherry-pick）

| 顺序 | Commit | 来源 Tag | 作用 | 是否必选 |
|---|---|---|---|---|
| 1 | `c680c80` | `v1.3.33` | 接入统一登录服务 `loginservice`：仅按 `zgsmAdminToken` Cookie 判登录态，未登录跳 `/login-service/api/v1/web/login?return_to=...`，不再兑换 `state`，不再调 `/userinfo`，401 仅提示不强跳 | **必选** |
| 2 | `8e603ea` | `v1.3.34` | 新增 `src/utils/jwtProfile.ts` 从 JWT 载荷直接解析展示个人信息（用户名、`sub`、`universal_id`、工号）；移除首页对老 `/oidc-auth/api/v1/manager/invite-code` 的调用 | **必选** |
| 3 | `99a2608` | `v1.3.35-beta.1` | 用量统计自定义日期范围发送带 `+08:00` 时区的 RFC3339 时间（实测老版 `quota-manager v4.2.1` 也强制校验 RFC3339 带时区，仅改动 `useUsageStatistics.ts` 3 行） | **推荐** |

### 2.2 明确排除的 Commit（不得合入）
- `bf3368b`、`f9d2a5d`、`93f6670`（`v1.3.30`）：外部静态维护公告拦截系统
- `5ce354e`、`3b4d911`、`bc30186`、`e352362`（`v1.3.31` ～ `v1.3.32`）：Credits 充值下线、下线公告与订单下架调试开关
- `b400193`、`1e9be92`（`v1.3.35`）：`receiver_subject_id` 转赠与“旧配额 id”删除线废弃引导

---

## 三、涉及文件与冲突解决指南

本次合入共涉及 **23 个文件**（17 个零重叠文件 + 6 个与跳过区间 `v1.3.30..v1.3.32` 有重叠的文件）。

### 3.1 零重叠文件（大概率直接干净合入）
- 新增文件：
  - `src/utils/login.ts`
  - `src/utils/jwtProfile.ts`
  - `src/__tests__/utils.jwtProfile.spec.ts`
  - `src/__tests__/utils.request.spec.ts`
- 修改文件：
  - `README.md`
  - `src/main.ts`
  - `src/router/guards/auth.ts`
  - `src/services/auth.ts`
  - `src/store/user.ts`
  - `src/components/common-header.vue`
  - `src/views/Login/login-page.vue`
  - `src/views/Reward/credit-reward-plan.vue`
  - `src/views/Home/components/profile-section.vue`
  - `src/views/Home/hook/useProfile.ts`
  - `src/views/Home/hook/useUsageStatistics.ts`（来自 `99a2608`）
  - `src/__tests__/router.guards.auth.spec.ts`
  - `src/__tests__/services.auth.spec.ts`
  - `src/__tests__/useProfile.spec.ts`

### 3.2 6 个重叠文件的精确冲突处理规则

| 文件 | 重叠原因（被跳过的改动） | 解决策略 |
|---|---|---|
| `.env.example` | `v1.3.30` 曾新增 `PROXY_TARGET_STATIC` | 仅追加 `PROXY_TARGET_LOGIN` 和 `VITE_LOGIN_SERVICE_BASE_URL`，**不引入** `PROXY_TARGET_STATIC` |
| `vite.config.ts` | `v1.3.30` 曾新增静态公告代理 | 仅在 `server.proxy` 中新增 `'/login-service'` 代理配置，**不引入**公告代理 |
| `src/utils/request.ts` | `v1.3.30` 曾在文件末尾新增 `getStaticJson` | 仅保留请求拦截器“无 token 删除 Authorization 头”和响应拦截器“401 不自动 `router.push('/login')`”，**不引入** `getStaticJson` |
| `src/views/Home/home-page.vue` | `v1.3.30` 曾引入 `useMaintenanceStore` / `MaintenanceState` | 仅应用 `8e603ea` 的变动：`<profile-section>` 改传 `user-name`/`user-id`/`universal-id`/`employee-number`/`@copy-universal-id`，以及 `loadMenuData` 的 `profile` 分支只调用 `await fetchUserQuota()`（移除 `fetchInviteCode()`），**不引入**维护状态逻辑 |
| `src/locales/zh.json` | `v1.3.30`～`v1.3.32` 曾新增维护/下线文案 | 仅应用两处变动：① `common.request.unauthorized` 改为 `"账号认证异常"`；② `homePage` 新增 `universalIdLabel: "配额ID："`、`employeeNumberLabel: "工号："` |
| `src/locales/en.json` | 同上 | 仅应用对应英文两处变动：`common.request.unauthorized` 改为 `"Account authentication error."`；`homePage` 新增 `universalIdLabel: "Quota ID:"`、`employeeNumberLabel: "Employee Number:"` |

---

## 四、适配老版 `quota-manager` 的补充微调（建议随本分支一并提交）

在完成上述 3 个 commit 的 cherry-pick 后，建议额外追加一个小提交解决两个面向老版 `quota-manager` 的体验与兼容性细节：

### 4.1 用户名 JWT 字段兜底（`src/utils/jwtProfile.ts`）
`v1.3.34` 的 `readJwtProfile` 当前只读取 `display_name`：
```ts
userName: text('display_name'),
```
但 `cs-user` 签发的新业务 JWT 中，非企业普通账号可能只有 `name` 或 `preferred_username`，没有 `display_name`，会导致页面用户名显示 `-`。建议调整为：
```ts
userName: text('display_name') || text('name') || text('preferred_username'),
```
并在 `src/__tests__/utils.jwtProfile.spec.ts` 补一条回退单测。

### 4.2 配额转出弹窗 ID 文案对齐（`src/locales/zh.json`、`src/locales/en.json`）
- 合并 `v1.3.34` 后，个人资料卡片会同时展示两个 ID：
  - **用户 ID**：`sub`（`usr_xxx`，**不是** UUID）
  - **配额 ID**：`universal_id`（UUID，**才是**老版 `quota-manager v4.x.x` `/quota/transfer-out` 接收的 `receiver_id`）
- 而 `v1.3.29` 的 `creditTransferModal` 中，输入框标签仍写着 `"接收人的用户ID："`，且表单校验强要求 UUID 格式。用户若复制“用户 ID（`usr_xxx`）”粘贴进来会被拦截。
- **建议微调**：将 `creditTransferModal.receiverIdLabel` / `validationReceiverIdRequired` 的文案由“用户ID”明确为“配额ID”（英文同步改为 `Recipient Quota ID:`），避免用户填错。

### 4.3 边角核查项
- `src/views/AnnualSummary/annual-summary-page.vue` 在 `v1.3.29` 中仍存在 `getInviteCode()` 调用。如果当前环境不使用年度总结页，可暂不处理；如果仍需开放该页面，需同步移除或降级 `fetchInviteCode`。

---

## 五、分步实施流程

### 步骤 1：保护现有工作区并切出分支
当前工作区有未提交改动（`mock/announcement.ts`）与未跟踪文件（`disable-credit-order.png`），切分支前先暂存：
```bash
cd /home/dengbin/project/costrict-credit-manager
git status
git stash push -u -m "wip before v1.3.29 new-login branch"
git checkout -b feat/v1.3.29-new-login v1.3.29
```

### 步骤 2：按顺序 Cherry-pick 核心提交
```bash
# 1. 接入 loginservice 统一登录 + 共享 Cookie
git cherry-pick c680c80
# 若 .env.example / vite.config.ts / request.ts / locales 有冲突，按 3.2 规则解决后 git cherry-pick --continue

# 2. JWT 载荷展示用户信息 + 移除老 /invite-code 调用
git cherry-pick 8e603ea
# 若 home-page.vue / locales 有冲突，按 3.2 规则解决后 git cherry-pick --continue

# 3. 修复自定义用量统计时间范围缺少时区（兼容老版 quota-manager v4.x.x）
git cherry-pick 99a2608
```

### 步骤 3：应用第四节补充微调
1. 更新 `src/utils/jwtProfile.ts` 的 `userName` 兜底逻辑并补充单测；
2. 调整 `creditTransferModal` 中英文标签文案为“配额ID”/“Quota ID”；
3. 单独提交为一个清晰 commit（如 `fix(legacy-quota): fallback jwt username and clarify quota id label`）。

### 步骤 4：静态检查、单测与构建验证
```bash
npm run type-check
npm test
npm run build
```
确认重点单测全部通过：
- `src/__tests__/router.guards.auth.spec.ts`
- `src/__tests__/services.auth.spec.ts`
- `src/__tests__/utils.jwtProfile.spec.ts`
- `src/__tests__/utils.request.spec.ts`
- `src/__tests__/utils.token.spec.ts`
- `src/__tests__/useProfile.spec.ts`
- 并确认代码库中**不存在** `useCreditsServiceCutoff`、`CREDITS_SERVICE_CUTOFF_AT`、`useMaintenanceStore`。

---

## 六、联调验收与部署配置清单

### 6.1 部署与网关配置（缺一不可）
1. **反向代理 `/login-service`**：
   - 将业务域名下的 `/login-service` 代理到 `loginservice` 服务（或者构建时设置 `VITE_LOGIN_SERVICE_BASE_URL=https://<login-domain>` 且保证共享父域 Cookie）。
   - 开发环境在 `.env.local` 配置 `PROXY_TARGET_LOGIN=http://127.0.0.1:8080`。
2. **`loginservice` 侧配置**：
   - `web.return_to_allowlist` 包含 `https://<业务域名>/credit/manager*`；
   - `cookie.http_only: false`、`cookie.path: "/"`，且 `cookie.domain` 覆盖前端所在域名（确保浏览器端 `Cookies.get('zgsmAdminToken')` 可读）。
3. **后端配套**：
   - `costrict-oidc`（`v1.2.17` + Hook 分支）接收 `loginservice` 的 `login.authenticated` Hook 并写入 `public.auth_users`；
   - 旧版 `quota-manager (v4.x.x)` 只读该 `auth_users` 表，从新 JWT 的 `universal_id` claim 识别用户。

### 6.2 端到端功能验收项
- [ ] **未登录访问 `/credit/manager`**：自动进入登录页；点击“立即登录”跳转 `/login-service/api/v1/web/login?return_to=...`，认证完成后回到原路径且不产生死循环；
- [ ] **已登录展示个人信息**：浏览器有 `zgsmAdminToken` 时直接进首页，不发 `/oidc-auth/api/v1/manager/userinfo` 和 `/invite-code` 请求；正确展示用户名、`sub`（用户 ID）、`universal_id`（配额 ID）及工号；
- [ ] **配额查询与流水**：调用 `/quota-manager/api/v1/quota`、`/quota/audit` 均返回 200，数据正常；
- [ ] **用量统计（含自定义日期）**：调用 `/quota-manager/api/v1/usage/statistics` 带 `+08:00` 时区参数，老版 `quota-manager` 正常返回；
- [ ] **配额转出 / 转入**：使用接收人的**配额 ID（UUID）**生成兑换码并兑换成功；
- [ ] **Credits 充值与活动页正常可用**：订阅/充值购买按钮可正常点击发起下单，活动菜单正常显示，**无**充值下线拦截或下线公告；
- [ ] **退出登录**：点击退出后 `zgsmAdminToken`（含父域共享 Cookie）被可靠清除，刷新后回到未登录状态；
- [ ] **401 异常表现**：模拟后端返回 401 时仅弹提示“账号认证异常”，不会删除 Cookie 或陷入重定向死循环。
