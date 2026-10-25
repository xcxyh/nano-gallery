# 阿里云部署

2026-10-25 已将本地 Next.js 项目部署到阿里云，域名为 https://nano-gallery.vnipanda.xyz/ 。

- SSH：`root@47.113.195.7`；使用已有 SSH 密钥，不在仓库保存密钥。
- 发布目录：`/opt/nano-gallery/releases/20261025-selfhosted`
- 当前版本：`/opt/nano-gallery/current` 符号链接。
- 应用：`nano-gallery.service`，www 用户运行，仅监听 `127.0.0.1:3020`，已开启开机自启和失败重启。
- Nginx：`/www/server/panel/vhost/nginx/nano-gallery.vnipanda.xyz.conf`
- ACME 校验目录：`/www/wwwroot/nano-gallery/.well-known/acme-challenge/`
- 证书：`/www/server/panel/vhost/letsencrypt/nano-gallery.vnipanda.xyz/`，本次到期时间为 2027-01-23。
- 自动续期：`/etc/cron.d/nano-gallery-cert-renew`，每天 04:39；剩余不足 30 天时续期，Nginx 检查通过后才重载。

## 发布更新

1. 在独立临时工作目录复制源码和 `.env.local`，不要覆盖本地未提交改动。安装与目标版本一致的依赖。
2. Next.js 配置使用 `output: 'standalone'`。运行 `npm run build` 和 `npx tsc --noEmit`。
3. 将 `.next/static` 复制到 `.next/standalone/.next/static`，把 `.env.local` 放在 standalone 根目录；如以后新增 public 目录，也一起复制。
4. 将 standalone 内容打包并上传到新的发布目录。环境文件权限设为 600，所有者 www:www。勿公开打包文件或密钥。
5. 将 current 链接切换到新版本，执行 `systemctl restart nano-gallery`。回滚时切回前一版本并重启。
6. 修改 Nginx 前备份配置，运行 `/www/server/nginx/sbin/nginx -t -c /www/server/nginx/conf/nginx.conf`，成功后再重载。
7. 验证 HTTP 301、HTTPS 首页和 JS/CSS 200、语言切换及登录回调。反向代理需要保留 Host、X-Forwarded-Host、X-Forwarded-Proto；并将 Next.js 返回的 localhost:3020 或 127.0.0.1:3020 Location 转为公网 HTTPS 地址。

## 运维

```sh
systemctl status nano-gallery
journalctl -u nano-gallery -n 50 --no-pager
systemctl restart nano-gallery
```

## 自建数据后端

2026-10-25 已将数据库、账号认证和图片存储迁移到同一台阿里云服务器。后端运行在 `/opt/nano-gallery/backend`，由独立 PostgreSQL、GoTrue、PostgREST 和 Storage API 容器组成。接口地址为 `https://nano-gallery.vnipanda.xyz/backend`；继续使用 Supabase SDK 是为了兼容协议，生产应用已不再连接 Supabase 托管平台。

迁移内容：9 个账号、9 条身份映射、8 条用户资料、60 条模板、297 个图片文件（243219967 字节）。原密码哈希、角色、积分、归属保留；图片已逐文件回读并校验 SHA-256。业务表校验和与原库一致（图片 URL 按新域名转换）。原 Supabase 与旧应用版本保留供回滚，旧 Vercel 入口不再作为数据写入入口使用，避免产生分叉。

部署文件与手册：[deploy/backend](../deploy/backend/README.md)。数据库不发布端口；Auth/REST/Storage 只监听回环地址，通过宝塔 Nginx 提供同域 HTTPS。匿名仅可读已发布模板和公开图片，普通用户不得绕过审核或修改积分，管理密钥只在服务器使用。

已设置每日 03:47（Asia/Shanghai）备份数据库和增量图片副本，位置 `/opt/nano-gallery/backend/backups`；初始 dump 已在 `gallery_restore_20261025` 中实际恢复并核对。异地备份尚未配置。

## 验收边界

生产构建及 TypeScript 检查通过。真实 Next.js 服务端操作已验证模板读取、模板保存及待审核状态、密码登录、会话保持、注销和公开 HTTPS 图片。另已验证原密码哈希/角色/积分/归属一致、行级访问隔离、禁止普通用户绕过审核与积分透支，临时验证记录均已清理。

Google Cloud 新回调已由用户确认添加，但服务器直连 Google 令牌接口超时；用户选择暂不配置代理，Google 登录尚不可用。生图未实际调用。需要配置可信出站网络后单独验证 Google 登录及生图。

项目尚未配置 ESLint，单独执行 npm run lint 会进入首次配置提示，本次未新增 ESLint 配置。生产密钥仅保留在服务器的受保护配置中；本地 .env.local 没有覆盖，仍是旧配置。本地调试对接自建后端前须按 .env.local.example 另行配置，不能把旧云库当作当前生产数据源。

## 回滚

切回原 `/opt/nano-gallery/releases/20261025` 并重启服务，会重新连接原 Supabase。原云端没有删除，但切换后的本地新增数据不会自动反向同步；生产恢复原后端前必须停止写入、导出本地增量并核对，不能直接切回后丢弃本地新增内容。
