# 阿里云部署

2026-10-25 已将本地 Next.js 项目部署到阿里云，域名为 https://nano-gallery.vnipanda.xyz/ 。

- SSH：`root@47.113.195.7`；使用已有 SSH 密钥，不在仓库保存密钥。
- 发布目录：`/opt/nano-gallery/releases/20261130-gallery-image-providers-default`
- 当前版本：`/opt/nano-gallery/current` 符号链接。
- 应用：`nano-gallery.service`，www 用户运行，仅监听 `127.0.0.1:3020`，已开启开机自启和失败重启。
- Nginx：`/www/server/panel/vhost/nginx/nano-gallery.vnipanda.xyz.conf`
- ACME 校验目录：`/www/wwwroot/nano-gallery/.well-known/acme-challenge/`
- 证书：`/www/server/panel/vhost/letsencrypt/nano-gallery.vnipanda.xyz/`，本次到期时间为 2027-01-23。
- 自动续期：`/etc/cron.d/nano-gallery-cert-renew`，每天 04:39；剩余不足 30 天时续期，Nginx 检查通过后才重载。

## 发布更新

结构化「做同款」使用 [Remix 迁移](../supabase/migrations/20261129_add_structured_remix.sql)。管理员可在模板管理中配置主体、底图及固定参考图。迁移给三个既有模板建立草稿，验收出图后在后台启用。生成作品存入私有 `remix-works`，由作品路由核对归属，用户确认发布时复制成品进入原有审核流程。主体原图只参与生图请求。

上线文字改造前先应用[输入方式迁移](../supabase/migrations/20261130_add_remix_inputs.sql)。公开列表使用 `remix_input` 决定把哪个输入排在前面。一般模板可提交文字、参考图或两者，依赖原图的模板按 `remix_requires_subject` 要求上传。管理员可在「配置做同款」中调整。服务端将用户输入与模板风格和固定参考图组合后发给模型。

发布会员版「高级编辑」时，需将新版应用和[会员权限迁移](../supabase/migrations/20261130_lock_template_advanced_editing.sql)一同切换。旧版画廊仍查询提示词字段，应用迁移后需运行新版。现有管理员可打开高级编辑，其他账号由服务端通过 `gallery_memberships.valid_until` 判定。订阅意向页不会创建会员记录。

升级积分单位时，先停止旧版应用接收生图请求，再运行[积分结算迁移](../supabase/migrations/20261130_refine_image_credits.sql)并切换新版。旧余额按 1 点换 15 点，保留可生成的 1K 张数。新账号送 45 点。迁移和应用互相依赖，应用回滚前需恢复对应的积分单位与结算函数，并核对切换后的扣点记录。

本次发布同时应用[账号生图限额迁移](../supabase/migrations/20261130_limit_image_generation.sql)与[订阅意向迁移](../supabase/migrations/20261130_add_subscription_preview.sql)，并设置 `SUBSCRIPTION_PREVIEW_ENABLED=1`。普通账号的工作室、做同款及个人 API 共用限额，同一账号一次执行一单，提交间隔至少 15 秒，滚动 24 小时最多提交 30 张。受理后的请求按提交张数占用额度。超级管理员保留无限积分、模板原始资料和后台管理权限，免于普通账号限额。

画廊首批模板随页面返回，公开列表缓存由模板发布操作失效。封面、预览和后台缩略图先在本机读取公开图片，再经 Next.js 转码。服务端通过本机 Auth、PostgREST 和 Storage 访问同一套后端，浏览器使用原公网服务地址。

2026-11-29 加入「我的 API」。个人生图支持 Gemini 和 OpenAI GPT Image，配置页提供对应平台的密钥入口。上线前应用 [个人密钥迁移](../supabase/migrations/20261129_add_personal_image_keys.sql)。应用按账号和供应商保存加密密钥，仅运行账号可读加密主密钥。

- `PERSONAL_IMAGE_KEY_FILE=/opt/nano-gallery/shared/personal-image-keys.key`。文件由 `www` 持有，权限 600，内容为 32 字节随机值的十六进制编码。跨版本复用。恢复数据库备份时需要恢复对应的主密钥。
- Gemini 使用现有 `GEMINI_HTTP_PROXY`。工作室只有使用站点 API 时扣站点积分，个人 API 由所选供应商账户结算。

新版「生图 API」可分别启停站点 Google 和 OpenAI，选择默认及开放模型。Google 读取原 `IMAGE_SETTINGS_FILE`，OpenAI 读取同路径加 `.openai` 的独立配置。站点默认读取超级管理员「我的 API」中对应供应商的加密密钥。多个管理员时以 `SITE_IMAGE_KEY_OWNER_ID` 指定负责站点生图的管理员。后台可为单个供应商配置专用 Key，配置文件只授予应用运行账号读写权限。后台测试核对密钥与所选模型是否可访问，启用前用文字和参考图各验证一次实际生成。

生产配置 `SITE_IMAGE_DEFAULT_PROVIDER=openai`，让默认入口使用已完成真实出图验收的 OpenAI。用户可手动切换供应商。Google 免费项目的零额度会显示计费或额度错误。

2026-11-29 上线模板后台和生图 API 设置。发布前应用 [参考图查询迁移](../supabase/migrations/20261129_add_template_reference_lookup.sql)。模板打开时通过小图接口展示参考图，通过生产机本地 PostgREST 取原图，并沿用模板的访问权限。中文后台位于 `/zh/admin`。

生图通过 `nano-gallery-gemini-proxy.service` 访问 Google Gemini 和 OpenAI。该服务运行官方 Mihomo v1.19.34，只监听 `127.0.0.1:3042`，只转发 `generativelanguage.googleapis.com` 和 `api.openai.com`，由 systemd 在开机时启动。GoTrue 的 Google 登录通过 WARP 访问 Google。

更换节点后需要重新验证模型访问。当前生产选择已经用现有个人密钥验证过的日本节点 `Japan-1`。订阅保存为 `/etc/nano-gallery/gemini-egress/subscription.url`，仅 root 可读。Mihomo 配置使用该订阅的节点快照。节点发生变化时，从订阅更新私有配置，再实际验证模型访问。回退时使用当前发布目录内的 `.env.local.bak-gemini-egress-*` 恢复应用配置并重启 `nano-gallery`。

应用环境中的配置如下。持久化目录由 `www` 独占，权限 700。由后台写入的生图配置文件权限为 600。

```dotenv
GALLERY_INTERNAL_REST_URL=http://127.0.0.1:3032
GALLERY_INTERNAL_AUTH_URL=http://127.0.0.1:3031
GALLERY_INTERNAL_STORAGE_URL=http://127.0.0.1:3033
GEMINI_HTTP_PROXY=http://127.0.0.1:3042
OPENAI_HTTP_PROXY=http://127.0.0.1:3042
IMAGE_SETTINGS_FILE=/opt/nano-gallery/shared/image-generation.json
```

2026-11-28 的画廊修复要求先执行 [参考图计数迁移](../supabase/migrations/20261128_add_template_reference_count.sql)。列表只读取参考图数量，打开模板时读取该模板的原参考图。公开画廊通过 Next.js 生成并缓存 WebP 封面。跨平台打包时，要从 lockfile 带齐目标服务器使用的 sharp 原生包和 libvips。原图继续由现有存储提供。应用可切回 `20261128-gallery-reference-detail`，继续使用当前阿里云数据库。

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

Google Cloud 的回调已由用户确认添加。GoTrue 通过 WARP 访问 Google 授权接口，应用通过 WARP 的本机端口访问 Gemini。配置和回滚见 [后端手册](../deploy/backend/README.md#google-与外部模型)。

项目尚未配置 ESLint，单独执行 npm run lint 会进入首次配置提示，本次未新增 ESLint 配置。生产密钥仅保留在服务器的受保护配置中；本地 .env.local 没有覆盖，仍是旧配置。本地调试对接自建后端前须按 .env.local.example 另行配置，不能把旧云库当作当前生产数据源。

## 回滚

切回原 `/opt/nano-gallery/releases/20261025` 并重启服务，会重新连接原 Supabase。原云端没有删除，但切换后的本地新增数据不会自动反向同步；生产恢复原后端前必须停止写入、导出本地增量并核对，不能直接切回后丢弃本地新增内容。
