# 运行说明

## 本地运行云端版本

安装Python3.12，运行 `pip install -r requirements.txt`。设置环境变量 `APP_PASSWORD` 后运行 `python cloud.py`，访问 `http://127.0.0.1:10000`。默认用户名admin。视频识别另需 `MOONSHOT_API_KEY`。`.env.example`仅为配置清单，`cloud.py`不自动加载它。

网页和分析后端通过同一个域名提供服务。外部端口由 `PORT` 指定，内部分析端口默认5006；如果本机已有服务占用5006，设置 `INTERNAL_PORT=15006`。

## Docker

`docker build -t jishizhian .`

`docker run --env-file .env -p 10000:10000 -v jishizhian-data:/app/data jishizhian`

先复制`.env.example`为`.env`并填写配置，不要将`.env`上传仓库。

## 网关画面

在可以访问网关的本地电脑上，设置：

```powershell
$env:CLOUD_URL = 'https://托管平台生成的域名'
$env:APP_USERNAME = 'admin'
$secret = Read-Host '网站访问密码' -AsSecureString
$env:APP_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
$env:GATEWAY_FEED_URL = 'http://10.65.242.175:5004/feed.jpg'
python gateway_relay.py
```

转发脚本保持运行，网关保持在线。小程序点击实时检测后，云端才开始对接收画面进行视频分类。停止检测或没有状态轮询后，分析会停止。网关转发本身通过Ctrl+C停止。

## 小程序

将`miniprogram/app.js`中的`apiBase`改为`https://你的域名/analysis/api`。开发者工具配置使用自己的AppID。云端要求HTTP Basic认证：小程序设置中输入网站用户名和密码，通过`cloudAuthorization`存储项提供请求头；不要把密码提交到源代码。尚未提供此设置页面，因此首次配置需在开发者工具Console执行：

```js
wx.setStorageSync('cloudAuthorization', 'Basic ' + wx.arrayBufferToBase64(new Uint8Array(Array.from('admin:你的ASCII密码', c => c.charCodeAt(0))).buffer))
```

此方式适合当前比赛演示账号，不等同于完善的多用户登录权限系统。小程序真机上线还需配置微信合法HTTPS域名。

## 检查

`python smoke_cloud.py`验证认证、网页、AI代理、上传和网关推送链路；不调用收费视觉接口。

`cd backend`后运行`python -m unittest test_video_gateway.py`验证模型输出及网关逻辑。
