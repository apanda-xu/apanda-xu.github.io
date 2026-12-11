---
title: "飞机图像分类实验"
category: "计算机视觉"
kind: "实验项目"
tags: ["PyTorch", "DenseNet", "VGG", "图像分类"]
featured: 1
summary: "围绕六分类任务组织 DenseNet 与 VGG 实验，保留数据划分、训练入口、推理 Notebook 和指标记录。"
repo: "apanda-xu/planes_classification"
repoId: 503250197
branch: "main"
sourceSha: "6853477ca98d6219998f7ebfa8525a7fa146f9ae"
sourceDate: "2022-06-14"
reviewed: "2026-12-11"
visibility: "public"
published: true
---

## 从分类模型到实验流程

这个项目记录了飞机图像分类的训练实践。相比只保留一个网络定义，仓库还包含数据划分、训练记录、推理与错误分析材料，便于回看模型和实验之间的关系。

## 实现内容

- **模型**：包含 DenseNet201 以及 VGG13、VGG16、VGG19 相关实现；已核读的分类头输出为六类。
- **数据**：`datasets/plane.py` 读取训练或测试清单，进行张量转换、归一化和尺寸调整。
- **训练**：DenseNet 与 VGG 分别有训练脚本；脚本中包含预训练权重加载、主干参数冻结及分类头训练设置。
- **实验记录**：保存了 loss、accuracy、precision、recall、F1 等指标文件，以及绘图、推理和错误查看 Notebook。

## 阅读与使用顺序

建议先查看数据清单与类别定义，再阅读 `datasets/plane.py` 和模型文件，最后检查 `train_densenet.py` 或 `train_vgg.py` 中的权重路径与训练参数。

这些脚本保留了当时实验的路径和 CUDA 假设，尚未整理成通用命令行接口。因此，这里提供的是代码导航，而不是未经验证的一键训练命令。

## 经验与边界

这个项目的价值在于把数据、模型、训练和分析放在同一条实验流程中。DenseNet 与 VGG 均为已有架构，项目展示的是分类实验的组织和应用实践。

现有日志和权重可以作为历史材料，但没有在本次整理中重新核对数据划分与全部指标，不据此宣称某一模型更优。重复实验时，应先明确相同的数据划分和评价口径。

## 源码与说明

- [README.md](https://github.com/apanda-xu/planes_classification/blob/6853477ca98d6219998f7ebfa8525a7fa146f9ae/README.md)
- [models/densenet.py](https://github.com/apanda-xu/planes_classification/blob/6853477ca98d6219998f7ebfa8525a7fa146f9ae/models/densenet.py)
- [models/vgg19.py](https://github.com/apanda-xu/planes_classification/blob/6853477ca98d6219998f7ebfa8525a7fa146f9ae/models/vgg19.py)
- [datasets/plane.py](https://github.com/apanda-xu/planes_classification/blob/6853477ca98d6219998f7ebfa8525a7fa146f9ae/datasets/plane.py)
- [train_densenet.py](https://github.com/apanda-xu/planes_classification/blob/6853477ca98d6219998f7ebfa8525a7fa146f9ae/train_densenet.py)
- [train_vgg.py](https://github.com/apanda-xu/planes_classification/blob/6853477ca98d6219998f7ebfa8525a7fa146f9ae/train_vgg.py)
