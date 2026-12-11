---
title: "手写数字识别实践"
category: "计算机视觉"
kind: "学习实践"
tags: ["PyTorch", "CNN", "Notebook"]
featured: 0
summary: "在一个 Notebook 中串起 MNIST 数据加载、卷积网络、训练、测试和模型保存，记录基础训练流程。"
repo: "apanda-xu/mnist"
repoId: 416629984
branch: "main"
sourceSha: "d38ac84d258e65e7828686fa9a73902fed7781b0"
sourceDate: "2021-10-20"
reviewed: "2026-12-11"
visibility: "public"
published: true
---

## 一个完整的基础训练练习

这个仓库用 PyTorch 完成 MNIST 手写数字识别，主要代码集中在 `mnist.ipynb`。它把数据、模型、优化和记录放在同一个可逐段阅读的 Notebook 中，适合回顾训练流程的基本组成。

## 主要内容

Notebook 使用 torchvision 加载 MNIST，通过包含卷积、BatchNorm、ReLU 和池化的网络提取特征，再用全连接层得到十类输出。训练使用交叉熵和 SGD，保留测试、模型权重保存、训练记录 JSON 和损失绘图逻辑。

配置还包含恢复训练和 DataParallel 选项，能够看到从一次性练习向可重复实验演进时需要处理的状态。

## 如何阅读

按配置、数据加载、网络定义、训练与测试、绘图的顺序打开 Notebook。运行前检查设备和并行配置，尤其是代码中预设的多 GPU 列表；单设备环境需要相应调整。

## 当前定位

这是历史学习实践，不是面向生产的分类工具。页面记录其代码结构与学习内容，不将保存的模型文件或旧输出直接当作新的性能验证。后续若重新整理，优先补齐环境说明与最小运行步骤。

## 源码与说明

- [README.md](https://github.com/apanda-xu/mnist/blob/d38ac84d258e65e7828686fa9a73902fed7781b0/README.md)
- [mnist.ipynb](https://github.com/apanda-xu/mnist/blob/d38ac84d258e65e7828686fa9a73902fed7781b0/mnist.ipynb)
