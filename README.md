# 稷视智安

校园安全平台：网页管理端、微信小程序和Python分析后端。项目在 [`jishizhian/`](jishizhian/)；仓库原有的 `birthday` 文件保留。

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/HuiyaLi507/code)

上面的按钮用于创建运行服务，不是已部署的网站地址。部署完成后的 HTTPS 地址由托管平台提供。

## 部署

1. 使用部署按钮登录Render并连接此仓库。
2. 设置 `APP_PASSWORD`（访问网站所需密码）与 `MOONSHOT_API_KEY`（项目视频识别所需密钥）。默认用户名为 `admin`。密钥只填在托管平台环境变量中。
3. 等待服务构建完成，打开Render生成的HTTPS地址。

GitHub存放源码，Python后端需要运行服务，不能直接由GitHub Pages执行。当前配置默认使用Render免费服务，不自动购买付费资源。免费实例有休眠和临时磁盘限制，重启或重新部署会丢失上传文件和事件记录。正式比赛需要稳定访问及持久化时，请使用常驻实例和挂载到`/app/data`的持久磁盘，或自行部署到服务器。

## 网关与小程序

- 网页入口：网站根路径。
- 小程序接口：`https://你的域名/analysis/api`，不是`127.0.0.1`。
- 内网网关不能被公网服务器直接访问，使用 [`gateway_relay.py`](jishizhian/gateway_relay.py) 在本地电脑转发画面，详见[运行说明](jishizhian/README.md)。

源码包不含API密钥、真实录像、事件存档和训练权重。视频分析使用云端视觉服务；其余模型仍保留项目原实现，未配置或缺少权重的模块不代表已实现生产级识别。

参考：[Render Python服务](https://render.com/docs/deploy-flask)、[免费服务限制](https://render.com/docs/free)。
