---
title: "Sinkhorn 最优传输学习笔记"
category: "学习参考"
kind: "上游 Fork"
tags: ["最优传输", "NumPy", "Sinkhorn"]
featured: 0
summary: "通过上游 Notebook 阅读最优传输的约束形式、熵正则与 Sinkhorn 迭代，并观察传输计划的可视化。"
repo: "apanda-xu/sinkhorn-optimal-transport"
repoId: 561128405
branch: "master"
sourceSha: "5e16d92516191c0e4361bd1222a43ffa2fe52d40"
sourceDate: "2018-12-16"
reviewed: "2026-12-11"
visibility: "public"
published: true
upstream: "https://github.com/mike-snow/sinkhorn-optimal-transport"
---

## 项目来源与用途

这是 `mike-snow/sinkhorn-optimal-transport` 的 Fork，以单个 Notebook 展示 Sinkhorn 迭代近似最优传输的过程。它在这里作为学习资料收录，推导和示例实现归属上游作者。

## Notebook 中的内容

内容从最优传输的线性规划形式开始，引入熵正则，再使用交替缩放迭代满足源分布和目标分布的边缘约束。示例使用 NumPy、Matplotlib 和 scikit-learn 构造一维分布、距离矩阵和传输计划，并观察迭代中的图像。

## 阅读时关注的问题

- 运输代价、源分布和目标分布分别对应什么。
- 正则强度如何影响运输计划的平滑程度。
- 迭代结果是否满足边缘约束，以及数值计算是否稳定。

这里保留的是理解方法的参考入口，没有增加未经核实的原创算法或性能结论。原 Notebook 显式构造矩阵，不能据此推断适用于大规模问题；学习公式时也应与权威教材或原论文交叉核对。

## 源码与说明

- [README.md](https://github.com/apanda-xu/sinkhorn-optimal-transport/blob/5e16d92516191c0e4361bd1222a43ffa2fe52d40/README.md)
- [sinkhorn.ipynb](https://github.com/apanda-xu/sinkhorn-optimal-transport/blob/5e16d92516191c0e4361bd1222a43ffa2fe52d40/sinkhorn.ipynb)
