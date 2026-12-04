# TaxManager

电子税务局风格的申报查询原型，基于 Vite + React + TypeScript 构建，部署目标为 GitHub Pages。

## 常用命令

```bash
npm run dev
npm run lint
npm run build
```

## 部署说明

GitHub Pages 子路径部署时通过 `VITE_BASE=/仓库名/` 构建，项目内的 `BrowserRouter`、静态资源路径和 `404.html` SPA fallback 都会跟随该 base 工作。

生产构建由 `.github/workflows/deploy-pages.yml` 执行，需要配置：

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

## 功能概览

- 登录页按电子税务局视觉还原，压缩后的背景图随登录页加载。
- 登录后门户首页、查询页、详情页按路由拆包加载。
- 查询页使用 Supabase `form_data` 数据，并支持 Excel 导入后的结构化查询。
- 详情页可基于导入 Excel 的网格数据预览并导出 PDF。

## 本地预览

在项目根目录运行 `cp .env.example .env.local`，填写 Supabase 的 Project URL 和 Publishable key（也支持旧版 anon public key），再运行 `npm run dev`。修改环境变量后需要重启开发服务。

## 增值税累计申报表

先在 Supabase SQL Editor 执行 `supabase/migrations/20261202190000_vat_cumulative_reports.sql`，再进入网站个人中心的账户中心，选择「导入增值税累计申报表（Excel）」上传 `.xlsx` 或 `.xls`（最多 20 MB）。

导入弹窗识别纳税人、所属期、Sheet 数和本期应补退税费，申报日期、更正类型和申报属性可以补充。从「我要查询 → 一户式查询 → 增值税相关信息查询」进入列表，必须填写完整、有效的所属期起止日期才能查询；初次进入、重置或只填写一端时不查询。点击申报表名称进入预览，左侧切换报表，右上角「导出报表」下载原 Excel。

累计申报表列表的「序号」支持双击打开删除确认框；确认后删除该条记录及原 Excel。已部署项目需在 Supabase SQL Editor 补充执行 `supabase/migrations/20261204130000_vat_cumulative_report_delete.sql`，为当前用户自己的记录增加删除权限。删除最后一页最后一条时自动回到上一页；原件清理失败会单独提示。
