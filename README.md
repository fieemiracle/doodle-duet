# 你画我猜 · Doodle Duet

[直接开始游戏](https://fieemiracle.github.io/doodle-duet/)

中文 H5 画猜游戏，支持鼠标、触控笔和手指。首页可切换「经典题库」与「大模型自由玩」。猜画只接受输入答案，支持回车提交。

## 大模型自由玩

在[游戏首页](https://fieemiracle.github.io/doodle-duet/)选择「大模型自由玩」，阅读提示后点「连接 Puter」。首次使用需要在浏览器中授权自己的账户。当前通过 [Puter.js](https://docs.puter.com/AI/chat/) 连接 [Kimi K3.1 Pro](https://developer.puter.com/ai/models/)。本机也可以通过下方的 Node.js 服务直接使用 Kimi。

- **AI 画我猜**　可选择「不限范围」、勾选一个或多个主题，或在「题目范围」输入自己的主题，例如「深海探险」。模型每题生成谜底、别名、提示和原创矢量笔画，浏览器逐笔播放。出题可能需要几十秒，画稿就绪后才计时。先在本地核对答案和别名，未匹配时再请模型判断是否同义。
- **我画 AI 猜**　没有预设题目。画好后点「让 AI 猜」。浏览器把画板上的墨迹裁剪、居中，转为白底 PNG。首次只发线稿和猜画指令，不带题目范围、谜底或题库候选。AI 给出一个猜测和所见特征，由玩家点「猜对了」或「没猜中」。选「再添几笔」可以继续作画，再次提交时还会发送最近最多 5 个被否定的猜测。
- **等待和重试**　等待网络和确认结果期间不扣时间。失败时保留画板或输入，是否重试由你决定。大模型可能出重复题、画错或猜错。自定主题仅影响 AI 出题。

### 账户和隐私

公开版默认使用经典题库。点击「连接 Puter」才加载第三方脚本，大模型需要网络，出题、识图和语义判分可能消耗[玩家的 Puter 账户额度](https://docs.puter.com/user-pays-model/)。取消等待时已发出的请求仍可能计费。按玩法，服务方会收到主题和近期题名、提交的线稿和先前猜错的词，或谜底和玩家输入。请勿提交敏感信息。刷新页面后默认恢复经典题库。

## 经典题库

共 102 道原创矢量题，可多选水果、动物、植物、成语、美食、交通、生活、自然、运动和乐器。「不限范围」混合整个经典题库。模型和画板都在浏览器本地运行，无需账号，画作不会发给模型服务。

- **AI 画我猜**　看逐笔出现的线稿，输入答案，可请求提示。
- **我画 AI 猜**　按题画图，每次抬笔更新本地预测。点击「画好了」时，预测中包含目标即得分。题目范围不超过 12 题时显示两项预测，其余显示三项。

## 揭晓与计分

作画时可选粗细笔、橡皮擦、撤销、重做或清空。答对、答错、跳过或超时都会给画作上色。手绘图自动填充封闭区域，未闭合的线稿可用彩色笔触呈现。经典题库另有参考图。

| 模式 | 规则 |
| --- | --- |
| 闯关 | 共 5 关，每关 5 题，分别猜中 2、3、3、4、5 题即可通关。经典题库和大模型各按两种角色独立记录进度。 |
| 计分 | 连玩 10 题，可选不限时。 |
| 倒计时 | 每局 5 题，每题可选 15、30、45、60 或 90 秒。每剩余一秒加 2 分，向上取整。 |

猜对每题得 100 分，连续猜对每次多 10 分，最高加 50 分。查看过提示或作画示例的题目减 30 分。答错、跳过和超时得 0 分，连对次数清零。设置、解锁进度和最近 50 局战绩存入当前浏览器的 localStorage。游戏不将画作或作答内容写入战绩。

## 在本机运行

需要 Node.js 18 或以上版本。运行游戏及测试无需安装依赖。

```sh
git clone git@github.com:fieemiracle/doodle-duet.git
cd doodle-duet
npm test
npm run dev
```

打开 [本机预览](http://127.0.0.1:5173/)。ES 模块与模型请求需要 HTTP 服务，请通过预览地址打开。适用于支持 Pointer Events、Canvas 2D、SVG 与原生 dialog 的现代浏览器。

如已在终端环境中配置 `KIMI_API_KEY`，请在同一终端中启动服务。打开「大模型自由玩」后点「启用 Kimi」，将通过本机服务调用 Kimi 开放平台，使用该密钥对应的账户额度。启动服务和运行测试本身都不调用模型。需要读取系统代理环境变量时，可用支持该参数的 Node.js 运行 `node --use-env-proxy server.js`。

密钥仅放在本机环境变量中，不要写到源码、网页或 Git 仓库。服务仅监听 127.0.0.1，限制请求来源和大小，一次处理一个请求。不要将这个本机服务直接暴露到公网。GitHub Pages 只托管静态网页，不会运行本机服务，也不需要你的密钥。

## 技术说明

`src/ai/prompts.js` 定义出题、看图和语义判分三个任务，`src/ai/cloud.js` 连接玩家账户或本机接口，`server/kimi.js` 调用模型。`src/ai/schema.js` 只接受限定格式的文字、配色与路径参数，并限制坐标及绘制复杂度。模型不能直接提供任意 SVG 标签。`src/ai/vision.js` 仅从手绘画板采集线稿，最长边 640 像素。

### 经典题库的模型

`src/art/` 存放路径、分层配色、提示及别名。`src/painter.js` 基于题目的原始路径生成三组带形变的草图，用卷积网络比较可辨识度，再沿选中的轮廓绘制。它依赖题库，并不生成任意文本对应的图像。模型暂不可用时，猜画模式可先播放标准线稿。

`src/ink.js` 处理笔迹、历史记录和填色。`src/brain.js` 裁剪手绘墨迹并转换成 28 × 28 灰度图，在浏览器里执行四层卷积和两层全连接网络。模型只接收像素，随后按用户选中的题目范围筛选预测，最后独立核对题目。原始权重位于 `model/sketch.bin`。游戏按输出通道使用 8 位量化，参数缩小到 133 KiB，随 `model/sketch-q8.js` 加载。网络慢时自动重试，期间玩家可以先画，程序暂用模糊轮廓的余弦相似度比对参考图。

66 个词使用了每类 1,600 张真人简笔画训练样本。全部 102 个词都补充了题库轮廓的增强数据。其余 36 个词（包含成语）缺少真人训练样本，画风偏离参考图时容易误判。将 JavaScript 推理用于 66 类各 200 张留出的原始灰度图，第一名命中 10,844 / 13,200（82.15%），前三名命中 12,217 / 13,200（92.55%）。该指标不覆盖画板预处理、额外的 36 个词或真实玩家的所有画法。

## 可选的经典模型训练

已经提交运行所需的权重。仅更改题目集合或训练模型时需要以下步骤。先将新题同步加入 `src/art/` 和 `training/labels.json`。在仓库根目录使用 Python 虚拟环境，并安装 curl、Node.js 和下列依赖。

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install numpy pillow torch
npm install --no-save --package-lock=false @resvg/resvg-js@2.6.2
python training/download.py
node training/templates.mjs
python training/train.py
python training/train.py --art
node training/pack.mjs
npm test
```

第一次训练输出中间权重 `first.pt`，第二次会更新 `model/`。抽取数据的脚本只取每类前 1,800 张图，约 90 MiB。CPU 和 Apple Metal 均可训练，运行环境可能影响结果。

## 部署

GitHub Pages 使用 `main` 分支根目录，推送后自动发布。本地资源通过相对路径引用，保留 `.nojekyll` 即可在仓库子路径运行。也可以直接将 index.html、assets、src、model 四项放入静态站点目录。

## 数据和字体

训练使用 Google Creative Lab 与玩家贡献的 [Quick, Draw! Dataset](https://github.com/googlecreativelab/quickdraw-dataset) 中部分 NumPy 位图，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 使用。对样本进行了缩放、镜像和形变增强，并与原创题库数据混合训练，仓库仅包含导出参数和训练脚本，不含原始玩家数据。

英文字体来自 [Fredoka](https://github.com/hafontia/Fredoka-One)，采用 [SIL Open Font License 1.1](assets/fredoka-LICENSE.txt)。
