# 阿里云部署

2026-10-25 已将本地 Next.js 项目部署到阿里云，域名为 https://nano-gallery.vnipanda.xyz/ 。

- SSH：`root@47.113.195.7`；使用已有 SSH 密钥，不在仓库保存密钥。
- 发布目录：`/opt/nano-gallery/releases/20261025`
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

## 验收边界

生产构建及 TypeScript 检查通过；HTTPS 首页、10 个 JS/CSS 资源、HTTP 跳转和取消登录回调均已验证。原 Supabase 项目初始处于 INACTIVE，已恢复到 ACTIVE_HEALTHY；从阿里云验证 Auth settings 与模板 REST 接口均返回 200，并读取到原有模板记录。Supabase Site URL 已迁移到 https://nano-gallery.vnipanda.xyz，登录回调白名单已加入当前域名的中英文 callback 地址。数据库及存储仍在原 Supabase，本次迁移应用服务并恢复原后端。Google 实际账号登录与生图尚未进行端到端测试。项目尚未配置 ESLint，单独执行 npm run lint 会进入首次配置提示，本次未新增 ESLint 配置。
