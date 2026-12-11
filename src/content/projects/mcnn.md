---
title: "多列卷积网络与人群计数"
category: "计算机视觉"
kind: "方法复现"
tags: ["PyTorch", "MCNN", "人群计数"]
featured: 2
summary: "用 PyTorch 实现 MCNN 人群计数流程，连接多尺度密度图预测、ShanghaiTech 数据加载、训练与测试。"
repo: "apanda-xu/mcnn"
repoId: 426228853
branch: "main"
sourceSha: "596e47263047f9cb72df93dc00d72cff2614ecf0"
sourceDate: "2021-11-09"
reviewed: "2026-12-11"
visibility: "public"
published: true
---

## 用密度图描述人群

在人群计数任务中，直接逐个检测密集人头会受到遮挡和尺度变化影响。MCNN 使用不同感受野的卷积分支提取特征，再融合为密度图。本仓库是对这一已有方法的 PyTorch 实践；MCNN 方法本身来自 Zhang 等人的研究。

## 代码如何组织

`models/mcnn.py` 实现三条卷积分支，起始卷积核分别为 9、7、5。三路特征在通道维拼接，再通过 1×1 卷积融合为单通道输出。

训练工程将配置、数据、网络和训练工具分开，提供 `train.py` 与 `test.py` 两个入口。README 给出了 ShanghaiTech Part A、Part B 的训练和测试用法，配置中还保留了日志、设备和恢复选项。

## 使用入口

按照仓库说明准备图像和密度图，并核对数据路径后，在仓库根目录执行：

```bash
python train.py --dataset SHHA --use_tensorboard True
python test.py --dataset SHHA
```

Part B 使用 `SHHB`。训练数据需要提前准备，并非克隆仓库后即可直接开训。

## 这份实现记录了什么

它保留了一个相对紧凑的人群计数实验结构：输入预处理、密度图回归、配置管理、训练和测试彼此衔接。适合用于阅读经典方法的实现，或回顾一个视觉实验从模型到运行入口的组织方式。

仓库记录的环境为 Python 3.7、PyTorch 1.7，属于历史实现。本页未重新运行训练，也不提供未经复核的准确率或计数误差结论；在新环境中使用时需要验证依赖与数据兼容性。

## 源码与说明

- [README.md](https://github.com/apanda-xu/mcnn/blob/596e47263047f9cb72df93dc00d72cff2614ecf0/README.md)
- [models/mcnn.py](https://github.com/apanda-xu/mcnn/blob/596e47263047f9cb72df93dc00d72cff2614ecf0/models/mcnn.py)
- [configs/default.py](https://github.com/apanda-xu/mcnn/blob/596e47263047f9cb72df93dc00d72cff2614ecf0/configs/default.py)
- [datasets/shha.py](https://github.com/apanda-xu/mcnn/blob/596e47263047f9cb72df93dc00d72cff2614ecf0/datasets/shha.py)
- [train.py](https://github.com/apanda-xu/mcnn/blob/596e47263047f9cb72df93dc00d72cff2614ecf0/train.py)
