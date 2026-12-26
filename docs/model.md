# 14B 人车配时模型与实验资料

## 下载和解压

[发布页](https://github.com/C6788/StoneLeaf/releases/tag/v0.2.0-sumo14b)含单页、演示视频、[SHA-256 校验清单](https://github.com/C6788/StoneLeaf/releases/download/v0.2.0-sumo14b/SHA256SUMS.txt)和以下独立下载项。基本演示只需要网页。模型包不包含通用 Qwen2.5-14B-Instruct 基座。

| 文件 | 用途 |
| --- | --- |
| [StoneLeaf-classroom.zip](https://github.com/C6788/StoneLeaf/releases/download/v0.2.0-sumo14b/StoneLeaf-classroom.zip) | 单页、60 秒演示、讲解步骤、11 组对照 CSV、网页服务和课堂回放配置 |
| [course-evidence.zip](https://github.com/C6788/StoneLeaf/releases/download/v0.2.0-sumo14b/course-evidence.zip) | 路口原始配时和 11 组课堂控制结果，含逐车、逐步行段、模型指令、路网与路径 |
| [live-example.zip](https://github.com/C6788/StoneLeaf/releases/download/v0.2.0-sumo14b/live-example.zip) | 从网页提交一条新指令后的原始输出，含 147 条模型指令与实际配时 |
| [signal14-runtime.zip](https://github.com/C6788/StoneLeaf/releases/download/v0.2.0-sumo14b/signal14-runtime.zip) | 三日需求、SUMO Harness、自然语言入口与网页使用的两份 LoRA |
| [training-and-evaluation.zip](https://github.com/C6788/StoneLeaf/releases/download/v0.2.0-sumo14b/training-and-evaluation.zip) | 主实验归档，约 1.23 GB，含 11 份阶段权重、训练与验证记录、试算场景、控制代码和逐场结果 |
| [training-initial.zip](https://github.com/C6788/StoneLeaf/releases/download/v0.2.0-sumo14b/training-initial.zip) | 三日混合初训样本、代码、配置、损失记录和早期纳什议价对照 |
| [training-supplement.zip](https://github.com/C6788/StoneLeaf/releases/download/v0.2.0-sumo14b/training-supplement.zip) | 车辆专用补训权重、1,011 条对话、18 场对照、自然语言控制源码 |

复核训练时，先将主实验归档解压到空目录，再把初训包、补训包解压到同一层，文件将合并到同一个 `mix14_control` 目录。主归档中的 `运行与复核.md` 给出分阶段校验命令。`mix14_control/训练试算场景.zip` 单独保存训练用场景。初训包中的旧日志已把机器绝对路径改为相对路径。线上运行包独立解压到 `signal14`，避免混入实验适配器。

## 模型如何改变信号

1. Harness 在可调整的时刻收集进口排队、近期到达、当前相位和行人状态。当前场景不从历史答案表读取控制动作。
2. 模型可以保持、请求缩短或延长试算，也可以申请行人窗口。SUMO 从相同状态评估候选。Harness 检查信号顺序、可用时长、黄灯、全红、清空和冲突等限制。
3. 当试算后仍有多个合法选项时，将用户偏好和试算结果交给 14B。模型在合法指令中选概率最高的一项。车辆常用动作是保持或将当前绿灯增减 2、3、5 秒，下一进口等量反向调整。安全岛额外放行窗口可以是 8、16、24 秒，具体由当次合法集合决定。
4. 模型提交后，Harness 执行并进入下一次观测。最终等待指标统计整场仿真。首次改灯示例只解释两套配时从何时开始分开。

基座以 NF4 四位量化加载。主适配器对注意力的 Q、K、V、O 投影做 LoRA 后训练，秩 16，alpha 32，dropout 0.05，可训练参数 25,165,824 个。主适配器控制车辆与安全岛，周五路缘专项试算返回时才切换到短停适配器。网页的周三场景使用主适配器。实验用的独立预测头只做离线复核。

## 训练过程

| 阶段 | 数据与起点 | 训练信息 |
| --- | --- | --- |
| 三日混合初训 | 周一、周三、周五混合，424 组训练片段生成 838 条对话 | `trainset`、`run_mix_01` |
| 第一轮工具调用 | 初训最佳权重，`runs3/dialogs` | 259 步，学习率 0.00007 |
| 第二轮 | 第一轮第 104 步，`runs3/combined` | 244 步，学习率 0.000038 |
| 主适配器 | 第二轮第 196 步，`runs3/dialogs3` 含 1,882 条对话，其中 1,498 条去重样本 | 157 步，学习率 0.000019 |
| 短停适配器 | 路缘短停、长等待、反例与回放混合，共 240 条 | 20 步，学习率 0.0000025 |
| 车辆专用实验 | 以主适配器为起点，补充 1,011 条车辆决策 | 85 步，学习率 0.000007，未设为默认 |

实际采用的权重分别在 `runs3/agent03/best` 与 `runs3/calibrated_lora/best`。各阶段的配置、随机种子和检查点见对应的 `config.json`、`complete.json` 及训练日志。只保留运行和复现实验所用的权重，不分发原始拍摄视频、账号凭据、通用基座和重复训练快照。

## 三日对照与课堂场景

| 三日共 18 场，按车辆或步行段汇总 | 车均等待 | 主横道段均等待 | 碰撞告警 | 行人卡滞 |
| --- | ---: | ---: | ---: | ---: |
| 路口原始配时 | 26.408 秒 | 46.896 秒 | 2 | 3 |
| 规则控制 | 25.415 秒 | 41.203 秒 | 2 | 0 |
| AI 自主配时 | 25.425 秒 | 41.281 秒 | 3 | 0 |

同批 56,453 辆车、3,360 个主横道步行段，与路口原始配时相比，两项均值分别下降 3.72% 和 11.97%。18 场均有两项改善。对照规则控制，仅 2 场两项都改善。模型仍有碰撞告警，当前用途限于课堂仿真。结果文件为 `runs3/summary/final_days_result.json`。

车辆专用补训在另一批 18 场中把车均等待从 25.428 秒降至 25.396 秒，把主横道段均等待从 40.763 秒降至 40.701 秒。与原模型相比只有 2 场两项同时下降。去掉含异常场景的一组种子会反转行人指标，因此仍用双适配器版本。详见 `runs3/summary/turn_eval.json`。

网页展示同一周三场景下的偏好变化。它与三日汇总采用不同分母。在线验证输入为“放学时过街学生比较多，请尽量让他们少等一轮，也给车流留足时间。”模型运行了 75 个决策点，42 次选择参考了用户偏好。主横道段均等待 43.862 秒，车辆平均等待 26.337 秒。与同一场的 AI 自主配时相比，行人每段少等 2.08 秒，车辆平均多等 0.17 秒。

## 服务接口

- `GET /api/status` 返回当前服务是否配置了运行包和基座。静态网页默认使用回放。
- `POST /api/jobs` 接收同源请求，需要 `Content-Type: application/json` 和 `X-StoneLeaf: 1`。请求体只有 `{"text":"放学了，让孩子们先过街"}`。提交后返回任务编号，正在运行时再次提交会收到 409。
- `GET /api/jobs/{id}` 返回当前任务的 `running`、`done` 或 `failed` 状态。完成后附带统计、首个不同的配时动作和回放轨迹。记录保存在服务器运行目录。网页不会发送附件内容。
