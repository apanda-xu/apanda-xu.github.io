# 私人档案登录与部署

## 使用方式

点击导航中的“私人档案”→“使用 GitHub 登录”。授权完成后回到原页面；项目目录合并公开与私有项目，可按可见性、分类和关键词筛选。首页也加入最近整理的私有项目，文章沿用站点的主题与阅读布局。

只有配置的 GitHub 数字账号 ID 可以登录。私有文章在授权后从档案仓库读取，不在公开源码、构建产物、站点地图或搜索索引中。

“刷新档案”重新读取最近整理的索引和文章；它不分析源代码或自动生成文章。源仓库的新提交仍按 [维护说明](MAINTENANCE.md) 核读后更新。

## 架构与会话

```text
公开访客 → GitHub Pages → 公开项目和静态文章
本人 → GitHub 授权 → 认证 Worker → GitHub 私有档案
                      ↓
              原主页合并显示项目与文章
```

- 网站继续由 `apanda-xu.github.io` 托管。`auth/` 是同一仓库内的独立 Worker，不需要第四个仓库或自有域名。
- GitHub App 只安装到档案仓库，权限为 `Contents: Read-only` 和自动附带的 `Metadata: Read-only`。
- Worker 校验账号数字 ID、档案仓库数字 ID、所有者和 Private 状态。它只提供索引及索引列出的文章，不提供任意文件路径代理。
- GitHub Client secret、用户访问令牌和刷新令牌只在服务端使用。会话存储采用支持免费计划的 SQLite 型 Durable Object；登录状态的一次消费和退出撤销使用强一致存储。
- GitHub 授权使用 state、浏览器绑定 Cookie 和 PKCE。返回主页时只传递短期、单次使用的交接码，该码还绑定浏览器临时验证值。接收后立即清除 URL 片段。
- 浏览器在本标签页的 `sessionStorage` 中保存最长 8 小时的本站会话凭据，仅能访问本站档案接口。它不具有 GitHub 仓库操作权限；GitHub 凭据和文章不会写入浏览器持久存储。站内切换及刷新可保持私人视图。
- Worker 的 `HttpOnly; Secure; SameSite=Lax` Cookie 最长有效 7 天，仅在顶层登录跳转时使用。本站会话过期或在新标签页打开时，点击登录可在有效期内恢复会话。接口请求使用本站会话凭据，不依赖第三方 Cookie。
- 退出立即清除当前私人内容并通知同源标签页，同时请求服务端撤销对应会话。服务端无法连接时界面明确提示撤销尚未确认；其他设备或页面的已下载副本无法远程收回。
- 私人接口使用 `Cache-Control: no-store`，没有 Service Worker 或离线文章缓存。正文使用 DOMPurify 清理，禁止自动加载外部图片、脚本和嵌入页面；外部链接不携带 Referer。

当前方案适用于个人档案，浏览器中的本站会话凭据仍需依靠站点脚本安全保护。不要在此站引入未经审阅的第三方脚本；该账号下其他同源 GitHub Pages 项目也应受同样信任。

## 首次配置

以下步骤需要站点所有者的 Cloudflare 与 GitHub 账号。密码、Client secret 和登录令牌不写入 Git，也不发送到聊天或报告中。

### 1. Cloudflare 免费账号与 Worker 地址

在 [Cloudflare 官方页面](https://dash.cloudflare.com/sign-up) 注册账号，保持 Workers Free 计划。本实现使用免费计划支持的 Workers 与 SQLite Durable Objects；额度按平台当前规则执行。普通公开访问不调用该服务。

在仓库根目录使用已锁定的工具：

```bash
npm ci
npm exec -- wrangler login --use-keyring --scopes account:read user:read workers_scripts:write
npm test
npm run test:worker
npm run auth:check
```

上述登录只申请账号信息读取和 Worker 管理权限；凭据加密保存，密钥使用系统凭据库。Wrangler 可能提示缺少其他产品的默认权限，本项目不需要这些权限，无需因此扩大授权。

`auth:check` 仅检查构建，不发布。得到本次部署授权后运行 `npm run auth:deploy`，记录返回的实际 `https://<worker>.<account>.workers.dev` 地址。首次部署尚无 GitHub 配置，`/health` 会返回 `{"ready":false}`，所有私人读取均拒绝；可据此配置固定的 OAuth 回调地址。需从日常浏览器确认该地址可访问；部分网络可能限制 `workers.dev`，不能仅以部署命令成功作为连通性验收。

### 2. 注册并安装 GitHub App

打开 [GitHub App 注册页](https://github.com/settings/apps/new)，在本人账号下创建 App：

| 设置 | 值 |
| --- | --- |
| App name | 自选唯一名称，例如 `apanda-xu Portfolio` |
| Homepage URL | `https://apanda-xu.github.io/` |
| Callback URL | 第一步真实 Worker 地址加 `/auth/callback` |
| Expire user authorization tokens | 保持启用 |
| Request user authorization during installation | 不勾选；从主页按钮发起授权 |
| Webhook Active | 不勾选；本功能不依赖 Webhook |
| Repository permissions → Contents | Read-only |
| Repository permissions → Metadata | Read-only（自动附带） |
| Where can this GitHub App be installed? | Only on this account |

安装 App 时选择 **Only select repositories**，仅选择 `portfolio-private`。本实现需要 Client ID 和 Client secret，不需要 GitHub App 私钥。

将 **Client ID** 写入 `auth/wrangler.jsonc` 的 `vars.GITHUB_CLIENT_ID`；注意它不是 App ID。该文件内数字账号/仓库 ID 已与当前站点核对，迁移账号时必须重新核验。

生成 Client secret 后，通过交互式输入写入 Worker Secret：

```bash
npm exec -- wrangler secret put GITHUB_CLIENT_SECRET --config auth/wrangler.jsonc
npm run auth:deploy
```

此时 `/health` 应返回 `{"ready":true}`。这仅说明必需配置齐备，不替代真实 GitHub 授权和读取验收。

### 3. 连接主页

在网站仓库 Settings → Secrets and variables → Actions → Variables 中添加 `PUBLIC_AUTH_ORIGIN`，值为实际 Worker 的 HTTPS origin，不带路径或末尾斜杠。这是公开配置，不是 Secret；前端不可配置 GitHub Client secret。

本地预览可将 `.env.example` 复制为 `.env.local` 后填写同一变量。完成验证并获得本次明确推送指示后发布主页，核对 Pages 的工作流与线上页面。没有配置该值时，私人入口明确显示“服务尚未启用”。

### 4. 真实账号验收

1. 未登录窗口打开主页：只有公开项目，网络请求不含私有简介或正文。
2. 使用 `apanda-xu` 从主页登录：回到原页面，目录合并私有项目，文章可以阅读。
3. 桌面和手机检查分类、搜索、文章、主题、页面刷新及返回操作。
4. 退出：当前页面私有内容消失，刷新、后退和原私有链接都不能恢复未授权内容。
5. 另一 GitHub 账号应被拒绝。测试时不要增加其他账号的档案仓库权限。
6. 检查 App 只安装在档案仓库、只有只读权限；检查公共构建无私有正文。

## 本地验证与维护

```bash
npm test
npm run test:worker
npm run auth:check
npm run build
npm run audit:site
npm run test:browser
```

`test:browser` 使用独立无头 Chrome、合成私有文章与模拟认证接口，无需真实凭据。通过 `CHROME_PATH` 指定非默认浏览器路径；证据默认写到忽略的 `test-results/owner/`。该入口会临时构建测试配置，并在结束后恢复正常构建，不修改 `.env.local`。

`test:worker` 在真实本地 workerd/SQLite 上执行请求、令牌交换、档案读取、退出和重定向拒绝；外部目的地由本地合成服务替代，不访问真实账号。它同时检查 Cloudflare 请求选项的实际兼容性。单元和浏览器模拟测试不能代替上一节的真实账号验收。

日常修改网站仅构建 Pages。修改 `auth/` 后单独执行测试和 Worker 部署；Pages 工作流不会自动部署 Worker。部署前核对两端使用的同一 `SITE_ORIGIN`、Worker origin、GitHub App callback URL。回滚网站时保留公开页面可用；停用私人功能可移除 `PUBLIC_AUTH_ORIGIN` 后重新构建，彻底撤销读取可在 GitHub 卸载 App。

本地调试使用 `npm run auth:dev`，测试用秘密可置于忽略的 `auth/.dev.vars`。不要把开发配置或运行数据加入提交。当前 Worker 不记录授权参数、令牌或文章正文，平台 observability 默认关闭。

## 参考

- [GitHub App 用户授权](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app)
- [GitHub 私有文件读取权限](https://docs.github.com/en/rest/repos/contents#get-repository-content)
- [Workers 免费额度](https://developers.cloudflare.com/workers/platform/pricing/)
- [SQLite Durable Objects 额度](https://developers.cloudflare.com/durable-objects/platform/pricing/)
