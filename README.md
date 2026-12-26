# StoneLeaf

用中文调整公常路与光侨路交叉口的信号配时，比较行人和车辆分别等了多久。交通工程导论课程项目，数据来自周一、周三和周五的交通调查。页面展示 SUMO 仿真结果。

[下载双击版网页](https://github.com/C6788/StoneLeaf/releases/download/v0.2.0-sumo14b/StoneLeaf.html) · [60 秒演示视频](https://github.com/C6788/StoneLeaf/releases/download/v0.2.0-sumo14b/StoneLeaf-demo.mp4) · [课堂演示包](https://github.com/C6788/StoneLeaf/releases/download/v0.2.0-sumo14b/StoneLeaf-classroom.zip) · [模型和训练资料](docs/model.md)

![行人优先方案及同一时刻的 SUMO 轨迹](docs/preview.png)

## 开始演示

用浏览器打开本仓库构建的 `dist/StoneLeaf.html`。在空输入框按 ↓ 或 ↑，可以在 11 条提示词与空白输入之间循环切换。按 Enter 或点击发送即可查看对应的配时回放。展示电脑无需安装 Node、SUMO 或大模型。

上方下载链接指向队友发布的 v0.2.0-sumo14b 版本，使用右上角的“开始演示”播放五步引导。要使用本仓库的键盘选词功能，请按下方步骤重新构建。

1. 输入“看看 AI 自主配时”。用同一批人车比较路口原始配时与 AI 自主配时。
2. 输入“行人优先一点，车也别等太久”。周三这一场，主横道段均等待从 45.94 秒降至 43.81 秒，车均等待从 26.17 秒升至 26.42 秒。
3. 追问“刚才具体怎么调的”。第一次差异在第 381 秒，南进口从 26 秒缩至 24 秒，北进口从 32 秒增至 34 秒。结果卡上方可以切换对照，首次改灯始终与 AI 自主配时比较。
4. 输入“从北边来的车先走”。查看四个进口各自的等待变化。也可以使用“再强一点”“适当放缓”“恢复 AI 自主配时”等追问。

**回放模式**按关键词匹配 AI 自主配时与 10 条已经交给 14B 的偏好，页面显示原始指令。所有方案使用周三晚高峰同一组扰动需求，种子 128001，共 2,184 辆车和 359 名行人，其中主横道按 145 个步行段统计。安全岛停等已计入过街等待。场景动画截取提交后的信号方案在 SUMO 中的 36 秒轨迹，每 0.5 秒采样，帧间插值显示。方向按车辆从哪一侧驶入命名。

**在线试算**通过下方 Python 服务启动。自定义目标由 GPU 上的 14B 和 Harness 重新执行，结果包括该次的动作、等待和轨迹。查看统计、追问决策过程、恢复 AI 自主配时、引导演示直接使用现有结果。网页询问其他日期会提示当前场景范围。周一、周五以及分时偏好可使用运行包中的命令行入口。

会话记录只保留在当前页面。附件仅显示文件名，网页不读取文件内容。语音输入依赖浏览器支持和麦克风权限，现场可直接打字。

## 开发与检查

使用 Node.js 22.12 或更高版本，在项目根目录执行。

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

构建同时生成适合静态托管的 `dist/index.html` 和可单独拷走的 `dist/StoneLeaf.html`。测试 Python 服务的本地访问和输入边界可执行 `python -B tests/test_server.py`。

## 接入 14B

在 GPU 服务器准备 [运行包](https://github.com/C6788/StoneLeaf/releases/download/v0.2.0-sumo14b/signal14-runtime.zip) 和本地 Qwen2.5-14B-Instruct 基座。解压运行包后按 `signal14/运行包说明.md` 安装依赖。保留当前仓库的 `tools/` 和构建产物 `dist/StoneLeaf.html`，也可将下载的单页放到该路径。

```bash
export QWEN_BASE=/path/to/Qwen2.5-14B-Instruct
export SIGNAL14=/path/to/signal14
export MIX_SUMO="$(command -v sumo)"
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
(cd "$SIGNAL14" && python -B run_signal.py --check --verify-base --base "$QWEN_BASE")
python -Bu tools/serve.py --runtime "$SIGNAL14" --base "$QWEN_BASE" --port 4173
```

服务仅监听服务器的 `127.0.0.1`。在展示电脑上使用 SSH 本地转发，保持这个终端开启。

```bash
ssh -N -L 4173:127.0.0.1:4173 -p PORT USER@HOST
```

打开 [本地页面](http://127.0.0.1:4173)，点击右上角“14B 仿真回放”，选择“14B 在线试算”，发送一句新目标。每次只接收一个任务。一次完整试算可能需要数分钟。试算失败会显示错误，可手动切换回放。推理配置和结果保存在运行包的 `results/web_*/128001/` 中。服务为本地演示设计，请保留回环地址与 SSH 转发。

## 重建与复核

下载 [课堂数据](https://github.com/C6788/StoneLeaf/releases/download/v0.2.0-sumo14b/course-evidence.zip)，解压后用 Python 3.11 和 SUMO 1.29.0 重新生成浏览器使用的统计与轨迹。

```bash
python -B tools/scenarios.py /path/to/course-evidence --sumo /path/to/sumo
npm run build
```

`src/data/classroom.json` 含 11 个方案和路口原始配时的对照指标。`tools/reference.json` 记录同场景的路线指纹、AI 自主配时的控制动作和观测指纹，供在线结果对齐。原始日志、在线试算样例、后训练数据、模型权重、三日对照和限制见[模型与数据说明](docs/model.md)。
