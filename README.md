# apanda-xu 的个人主页

基于 Astro 和 Markdown 的个人主页，发布地址为 <https://apanda-xu.github.io/>。公开页面静态发布；本人通过 GitHub 登录后，可在同一网站浏览、搜索公开与私有项目。普通访客无需登录，也不会请求私人档案接口。无第三方字体或统计脚本。

私人视图使用 GitHub App + Cloudflare Workers，仅允许指定账号读取档案仓库。首次配置见 [私人档案登录与部署](docs/PRIVATE_ACCESS.md)。未配置认证服务时，公开站点仍完整可用，私人入口会提示服务尚未启用。

## 本地使用

使用 `.node-version` 指定的 Node 版本（当前为 26.15.0），在仓库根目录执行：

```bash
npm ci
npm run dev
```

生产构建与预览：

```bash
npm test
npm run test:worker
npm run build
npm run audit:site
npm run preview
```

开发或受限环境可设置 `ASTRO_TELEMETRY_DISABLED=1` 关闭 Astro 遥测。Windows PowerShell 使用 `$env:ASTRO_TELEMETRY_DISABLED = '1'`。

## 内容维护

每个公开项目对应 `src/content/projects/<项目名>.md`。简介、分类、标签和源版本保存在 frontmatter；正文使用 Markdown。首页、目录、文章和站点地图都读取同一内容集合。

- `visibility` 必须是 `public`，`published: true` 才生成页面。
- `repoId` 是 GitHub 仓库数字 ID，用于防止同名仓库替换后误发布。
- `sourceSha` 和 `branch` 记录已经核读的源码版本，不因检测到新提交自动前移。
- `reviewed` 是文章整理日期；`sourceDate` 是对应源码的提交日期，两者含义不同。
- `featured` 决定首页排序，较大数字优先；设为 0 后仍出现在完整目录。
- `kind` 区分工具、实验、方法复现和上游参考，不能把上游成果当作个人原创。

详细刷新流程见 [维护说明](docs/MAINTENANCE.md)。不要把私有仓库正文、项目清单、内部备注或采集证据放入本仓库，即便设置 `published: false`，公开 Git 历史仍可读取。

## 主题与交互

首页以个人介绍和项目选摘为主，项目按行展示分类、简介和源码年份。公开与私有项目使用相同排版。文章正文在桌面上采用 17px 字号、最高 700px 行宽；手机上使用 16px 字号。文章目录在桌面侧栏显示，手机上可折叠，当前章节随阅读位置更新；版本与来源放在文末的原生折叠区中。目录增强逻辑集中在 `src/lib/reading.ts`。

日间采用雾蓝灰背景 `#eef2f5`、灰白表面 `#f5f7f9` 与海蓝主色 `#2864c7`。夜间采用石墨蓝：深灰背景 `#171b22`、代码区 `#202630`、灰白正文 `#dce2ec` 和柔和蓝色强调 `#8ab4f8`。私人档案弹窗使用稍亮的 `#29313d` 区分层级。主题颜色统一在 `src/styles/global.css` 中维护。

动效只用于短暂的页面标题入场（240ms）、弹窗（160ms）和链接反馈。项目列表不做滚动显现或悬浮位移，所有正文始终可见。动画样式集中在 `src/styles/motion.css`，不引入动画依赖。系统开启“减少动态效果”后立即关闭动画和滚动过渡；键盘聚焦无需等待动画结束。JavaScript 失效时公开文章与原生目录仍可阅读。

自动主题固定按 `Asia/Shanghai` 判断：07:00 起日间，19:00 起夜间。手动选择在浏览器本地保存；页面唤醒和每 30 秒重新判断自动模式。首屏内联脚本与测试共用同一解析函数。浏览器禁用存储时仍可切换，刷新后回到自动模式。

搜索和分类完全在本地运行。公开视图的条件可通过 URL 分享；私人视图的关键词和分类不写入 URL。禁用 JavaScript 时全部公开项目仍可阅读，私人内容需要登录并启用 JavaScript。

## GitHub Pages 部署

1. 仓库名称必须是 `apanda-xu.github.io`，默认分支为 `main`。
2. 在 Settings → Pages 中将 Source 设为 **GitHub Actions**。
3. 获得本次明确推送指示后推送代码；检查“检查并发布个人主页”工作流和最终 URL。

工作流在主分支推送、手动执行和北京时间每日 06:37 运行；PR 只构建检查，不部署。运行时先确认已收录仓库仍公开且身份匹配，再从 Actions 临时检出目录排除不可公开读取的文章，构建并部署。此过程不向任何代码仓库推送提交。

文章更新报告保存在 Actions 的任务摘要中，不自动改写正文。定时运行可能延迟，公共仓库长期无活动时 GitHub 也可能暂停定时工作流；因此权限变化后应主动手动触发并检查部署结果。此前进入公开 Git 历史或被外界保存的内容不能通过重新部署收回。

私有仓库转为公开后，先审阅可发布的项目介绍，再将它加入本仓库。不会把内部备注自动转为公开文章。

## 项目结构

```text
src/content/projects/   项目简介、正文与源版本
src/components/         共享项目条目与登录弹窗
src/layouts/            页面布局与主题启动逻辑
src/pages/              首页、目录、文章、关于与站点地图
src/styles/             自适应日夜主题
auth/                   独立部署的认证 Worker 与会话存储
scripts/                更新检查与发布产物检查
tests/                  时间边界、身份、权限与浏览器回归
```

