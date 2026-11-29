# Nano Gallery 自建后端

生产位置：`/opt/nano-gallery/backend`。使用 PostgreSQL 17、GoTrue、PostgREST 和 Storage API；这些开源服务均运行在阿里云，不依赖 Supabase 托管平台。

## 结构

- `compose.yaml`：四个独立容器，数据库不发布端口，其他端口只绑定回环地址。
- `gateway.conf`：宝塔 Nginx 的内部网关，监听 `127.0.0.1:3030`。
- `schema.sql`：业务表、行级权限和原子积分扣减函数。
- `storage-permissions.sql`：存储服务初始化后执行的授权。
- `bootstrap.py`：首次生成随机数据库密码与 JWT 密钥；已有 `.env` 时拒绝覆盖。
- `import-data.py`、`migrate-storage.py`：一次性导入和文件哈希验证，读取私密导出目录。
- `verify-backend.py`、`verify-app.py`：迁移期间的人工验收，创建并清理临时测试记录，不是日常巡检。
- `backup.sh`：备份数据库并增量保存图片副本，不传播删除、不自动清理旧备份。

## 重新搭建

这是初始化空数据库的流程，不要对已运行的生产库重复执行 schema.sql。

1. 在新目录放置这些文件，在可信环境运行 `python3 bootstrap.py`。如恢复 Google 配置，可传 `--google-config` 指向权限 600 的原 Auth 配置导出。
2. `.env` 和 `init/roles.private` 必须为 600；PostgreSQL Alpine 的初始化用户 UID 为 70，私密角色文件需由该用户可读。root 运行 bootstrap.py 会设置对应所有权。
3. `docker compose up -d db auth rest`，等认证迁移完成，再执行 schema.sql。
4. `docker compose up -d storage`，待服务就绪后执行 storage-permissions.sql。
5. 导入原 auth.users、auth.identities、public.profiles、public.templates；在部署机器的 `migration-export/` 放置同名 JSON。保留原用户 ID 和密码哈希，不迁移旧登录会话。
6. 迁移文件时保留 bucket、路径和公开属性，并逐文件校验；业务数据中的旧 Storage URL 改为新域名。不要只迁移 storage.objects 元数据。
7. 配置同域 `/backend/auth/v1/`、`/backend/rest/v1/`、`/backend/storage/v1/`。应用环境中的 Supabase SDK URL 设置为 `https://nano-gallery.vnipanda.xyz/backend`，公开 key 与服务端 key 使用自建实例生成的值，并重新构建前端。

原始导出和 Google 配置不进 Git。init/roles.sql.template 只有占位符，运行时私密文件由 bootstrap.py 生成。

## 生产权限

匿名用户只读已批准且发布的模板、公开 bucket 图片。登录用户可读取自己的资料和模板；普通用户新增模板必须待审核。管理员通过应用服务器执行审核。积分变更和用户管理只允许服务角色，数据库及服务密钥不得进入浏览器。

## Google 与外部模型

Google OAuth 的授权回调是 `https://nano-gallery.vnipanda.xyz/backend/auth/v1/callback`，沿用原 Google Cloud OAuth 客户端和账号身份映射。阿里云直连 Google 超时的环境可使用 `compose.google-egress.yaml`。GoTrue 经私有 Docker 网络使用 WARP。WARP 注册状态保存在权限为 700 的 `data/google-egress/`，更换容器时继续使用。站内生图通过独立的 Mihomo 服务访问 Google Gemini 和 OpenAI 官方 API。 [生产部署说明](../../docs/aliyun-deployment.md#发布更新)

在阿里云上重建时，从 Cloudflare 官方 APT 仓库取得并验证 `cloudflare-warp_2026.8.2115.0_amd64.deb`，保存为 `google-egress/warp.deb`。已验证版本的 SHA-256 为 `9667fccceb7b9b80c18cfeafb0a0f183b3070424c8d9f8a1cfba35311aa155c1`。先用以下命令启动代理，等健康检查成功后把这份配置安装为 `compose.override.yaml`，只重建 `auth` 服务。

```sh
docker compose -f compose.yaml -f compose.google-egress.yaml up -d --build --no-deps google-egress
docker compose ps
```

验收包括重启代理后读取 Google 发现文档、线上授权跳转到原回调，以及用已有账号登录并刷新页面确认会话。使用管理员账号在「管理后台 → 生图 API」保存 Gemini API Key 和模型。在生产应用中验证真实生图与保存。回滚代理时恢复原 Compose override，并重建 `google-egress`。

## 备份与恢复

每日 03:47（服务器 Asia/Shanghai）由 `/etc/cron.d/nano-gallery-backup` 调用 backup.sh。数据库 dump 放在 `backups/database/`，图片副本放在 `backups/storage/`。备份目录 700，dump 与校验文件受 umask 077 保护，不自动删除历史。

先把 dump 恢复到新数据库验证，再考虑生产恢复：

```sh
docker compose exec -T db createdb -U postgres gallery_restore
docker compose exec -T db pg_restore -U postgres -d gallery_restore --exit-on-error < backups/database/选定版本.dump
```

生产恢复需在维护窗口停止写入，恢复数据库和对应图片副本。不要将只备份数据库表述为图片文件也已备份。当前备份位于同一台服务器，异地备份尚未配置。历史保留和容量由维护工作区巡检后人工管理。
