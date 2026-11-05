# 白玉京 2.0

## 界面与交互

保留白玉京云海仙宫、左上天气、竖排仙碑、右上半月农历和宜忌、中间最多六个常用网站、下方可滚动收藏。新增分层云雾、金色微粒、星轨、仙碑扫光、轻微鼠标视差、昼夜主题、专注模式、搜索快捷键及统一的弹窗过渡。

昼夜和动效偏好保存在当前浏览器。隐藏页面时停止粒子绘制；系统要求减少动态效果时停止背景运动。效果由本地 CSS、Canvas 和浏览器动画能力实现，未增加在线脚本依赖。

色彩以玉白、松绿、雾青和鎏金为主。收藏与品牌保留楷体，时钟使用 Georgia，长篇问答采用系统中文字体。暗色模式单独调整文字、表单和图标底色。

## 登录、额度和记录修复

- 首页启动不再因为上次未完成的 GPT 登录自动打开设置弹窗。
- 重新打开浏览器时恢复已保存的 ChatGPT 连接；首次授权成功后可自动获取账号可用模型。
- 未完成的 OAuth state、nonce 和 PKCE 验证信息随本机会话加密保存，可在连接层重启后继续完成有效期内的回调。
- 现有账号正常登录不强制重复同意；仅在明确需要重新授权套餐时请求 consent。
- 临时网络故障、额度服务不可用不会清除已保存会话；只有确定失效的刷新凭据才清除。
- 保留上游 HTTP 状态、错误代码、请求编号及恢复动作，不再把不同限额或授权问题都归为 502。
- Codex 新增官方账号状态、网页登录、设备码登录和额度读取。套餐窗口、重置时间与额外积分分别显示；未知数据不作为零额度。
- 已有桥接记录的 Codex 路径失效时，自动查找当前安装的 Codex；不修改用户全局配置或替换其他桥接。
- 消息、草稿、待发送附件和当前会话使用一个 IndexedDB 事务保存；聊天备份也包括草稿和待发送附件。
- 切换 AI 连接时保留当前对话。切换 ChatGPT 账号时清理旧账号的模型选择。

## 图片和文件

支持 PNG、JPEG、WebP、GIF、PDF、DOCX、XLSX、PPTX、文本及代码文件；每条消息最多 6 个文件，单个最多 8 MB。图片检查真实文件格式，较大图片按需缩放和压缩。Office 文件提取文字，不执行宏。

PDF 提供三种读取方式：

| 方式 | 适用情况 |
| --- | --- |
| 逐页图片 | 本地 Codex 或支持视觉的兼容 API；每个 PDF 最多 12 页 |
| 原生 PDF | ChatGPT 或明确支持 PDF 输入的接口与模型 |
| 提取文字 | 文本模型；无法读取扫描件中的画面 |

模型是否支持视觉或原生 PDF 由服务商决定。浏览器不能读取的文件会明确报错，不会假装已理解。聊天支持安全 Markdown、代码块和代码复制。

## 多 AI 接入

提供 ChatGPT、Qwen 千问、DeepSeek、Kimi、GLM 智谱和 Gemini 的官网入口与官方 API 地址预设。API Key、地区地址和模型权限需由用户自行配置；网页会员与 API 额度分别计算。模型由接口获取或手动填写，不把示例目录当作账号授权证明。

扩展版新增实验性“网页版接力”：每个白玉京对话使用独立官网标签页，只在用户发送时填入文字、点击发送并读取新回答。需要用户主动授予所选网站访问权限、在官网登录并自行完成安全验证。不读取 Cookie、访问令牌，不使用隐藏接口，也不改写网站的安全响应头。普通网页无法直接跨域读取第三方官网对话。

网页版接力暂不自动上传图片或文件。此时请使用官方 API / 本地 Codex，或到官网手动上传。官网改版、地区限制、服务条款或账号验证可能让适配失效，失败时会明确提示，不宣称所有官网均已实测可用。

## 已完成验证

- 50 项 Node.js 测试及收藏、半月农历检查通过。
- 浏览器实际上传图片、PDF、Word、Excel、PPT、文本六种合成附件，关闭页面后恢复六个附件及未发送草稿，随后成功发送并显示 Markdown 回答。
- 本地 Codex 返回 8 个模型，成功读取已登录账号的真实套餐窗口与积分数据。
- 真实 Codex 图片/文本问答返回：“图片的主要颜色是红色，校验数字是4387。”
- 六家官网适配的合成 DOM 测试通过；这不等同于六家真实账号登录与问答已经完成。
- 桌面与手机宽度检查、昼夜切换、静止模式及主页无登录弹窗检查通过。

## 调研与官方资料

仅作架构、交互和兼容性研究，未引入下列项目的网页桥接代码。

- [Tabliss](https://github.com/joelshepherd/tabliss)：浏览器新标签页的轻量入口与组件组织。
- [Anime.js](https://github.com/juliangarnier/anime)：交互动画与时间编排参考。
- [React Bits](https://github.com/DavidHDev/react-bits)：视觉动效参考；保留现有原生页面结构。
- [AI Bridge](https://github.com/RenZekta/AI-Bridge)：浏览器扩展通过已登录网页交互的架构研究。
- [OpenAI 注册与登录](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)
- [OpenAI 错误与恢复](https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery)
- [Codex App Server](https://learn.chatgpt.com/docs/app-server)
- [Qwen OpenAI 兼容接口](https://help.aliyun.com/en/model-studio/compatibility-of-openai-with-dashscope)
- [DeepSeek 官方 API](https://api-docs.deepseek.com/)
- [Moonshot / Kimi 官方文档](https://platform.moonshot.cn/docs)
- [智谱官方文档](https://docs.bigmodel.cn/)
- [Gemini OpenAI 兼容接口](https://ai.google.dev/gemini-api/docs/openai)

## 安装和访问

扩展与本地连接包请一同更新到 2.0.0，保留原扩展身份和自己的 `bridge.config.json`、`proxy.config.json`。本地地址保持 `http://127.0.0.1:17655/`，已有浏览器数据不换端口。

本地页和扩展首页始终可直接使用。线上站点若仍设为私人，则托管平台仍会要求站点所有者登录；这是独立于白玉京 AI 授权的访问设置。
