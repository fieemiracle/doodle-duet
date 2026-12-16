# 你画我猜 · Doodle Duet

[直接开始游戏](https://fieemiracle.github.io/doodle-duet/)

两人份的画笔，一个人也能玩。浏览器里运行的中文 H5 游戏，支持鼠标、触控笔和手指操作。游戏和识别模型都是静态文件，不需要账号、后端或 API 密钥。

## 玩法

- **AI 画我猜**　观察逐笔出现的线稿，选择答案或打字提交。可以请求文字提示。
- **我画 AI 猜**　按题目用黑色画笔作画。每次抬笔都会更新 AI 的猜测，支持粗细笔、橡皮擦、撤销、重做和清空。点「画好了」时，屏幕上的候选中包含目标就得分。题目池不超过 12 题时显示两项，其他情况显示三项。
- **揭晓**　答对、答错、跳过或超时都会上色。手绘图自动填充封闭区域，未闭合的线稿可用彩色笔触呈现，并在旁边展示参考图。空白画板只展示参考图。

共有 102 道原创矢量题，主题可多选，包括水果、动物、植物、成语、美食、交通、生活、自然、运动和乐器。「不限范围」会混合整个题库，仍然限于这 102 个词。

| 模式 | 规则 |
| --- | --- |
| 闯关 | 共 5 关，每关 5 题，分别猜中 2、3、3、4、5 题即可通关。两种角色分别记录解锁进度。 |
| 计分 | 连玩 10 题，可选不限时。 |
| 倒计时 | 每局 5 题，每题可选 15、30、45、60 或 90 秒。每剩余一秒加 2 分，向上取整。 |

猜对每题得 100 分，连续猜对每次多 10 分，最高加 50 分。查看过提示或作画示例的题目减 30 分。答错、跳过和超时得 0 分，连对次数清零。设置、解锁进度和最近 50 局战绩存入当前浏览器的 localStorage。画布不会上传。

## 在本机运行

需要 Node.js 18 或以上版本。运行游戏及测试无需安装依赖。

```sh
git clone git@github.com:fieemiracle/doodle-duet.git
cd doodle-duet
npm test
npm run dev
```

打开 [本机预览](http://127.0.0.1:5173/)。ES 模块与模型请求需要 HTTP 服务，请通过预览地址打开。适用于支持 Pointer Events、Canvas 2D、SVG 与原生 dialog 的现代浏览器。

## 模型与题库

`src/art/` 存放路径、分层配色、提示及别名。`src/painter.js` 基于题目的原始路径生成三组带形变的草图，用卷积网络比较可辨识度，再沿选中的轮廓绘制。它依赖题库，并不生成任意文本对应的图像。模型暂不可用时，猜画模式可先播放标准线稿。

`src/ink.js` 处理笔迹、历史记录和填色。`src/brain.js` 裁剪手绘墨迹并转换成 28 × 28 灰度图，在浏览器里执行四层卷积和两层全连接网络。模型只接收像素，随后按用户选中的题目范围筛选预测，最后独立核对题目。原始权重位于 `model/sketch.bin`。游戏按输出通道使用 8 位量化，参数缩小到 133 KiB，随 `model/sketch-q8.js` 加载。网络慢时自动重试，期间玩家可以先画，程序暂用模糊轮廓的余弦相似度比对参考图。

66 个词使用了每类 1,600 张真人简笔画训练样本。全部 102 个词都补充了题库轮廓的增强数据。其余 36 个词（包含成语）缺少真人训练样本，画风偏离参考图时容易误判。将 JavaScript 推理用于 66 类各 200 张留出的原始灰度图，第一名命中 10,844 / 13,200（82.15%），前三名命中 12,217 / 13,200（92.55%）。该指标不覆盖画板预处理、额外的 36 个词或真实玩家的所有画法。

## 可选的模型训练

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

GitHub Pages 使用 `main` 分支根目录，推送后自动发布。全部资源通过相对路径引用，保留 `.nojekyll` 即可在仓库子路径运行。也可以直接将 index.html、assets、src、model 四项放入静态站点目录。

## 数据和字体

训练使用 Google Creative Lab 与玩家贡献的 [Quick, Draw! Dataset](https://github.com/googlecreativelab/quickdraw-dataset) 中部分 NumPy 位图，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 使用。对样本进行了缩放、镜像和形变增强，并与原创题库数据混合训练，仓库仅包含导出参数和训练脚本，不含原始玩家数据。

英文字体来自 [Fredoka](https://github.com/hafontia/Fredoka-One)，采用 [SIL Open Font License 1.1](assets/fredoka-LICENSE.txt)。
