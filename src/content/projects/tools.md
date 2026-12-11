---
title: "视觉数据处理工具集"
category: "数据工具"
kind: "工具集"
tags: ["Python", "COCO", "数据处理"]
featured: 3
summary: "围绕视觉任务的数据准备，整理标注格式转换、点标注处理、边界框计算和图像转视频等独立脚本。"
repo: "apanda-xu/tools"
repoId: 410811097
branch: "main"
sourceSha: "f5003ba3cb0f197954f09bfb58c44de59c044f88"
sourceDate: "2025-05-06"
reviewed: "2026-12-11"
visibility: "public"
published: true
---

## 从重复的数据准备工作开始

视觉任务往往需要把不同工具、不同数据集的标注整理成模型能够读取的格式。这个仓库收集了这些过程中的小工具：按任务分目录，按需使用，而不是要求先接入一个完整框架。

## 仓库里的工作

- **标注转换**：`labelme2coco` 处理 LabelMe JSON 标注，`labelimg2coco` 处理 LabelImg XML 标注，整理为 COCO 格式。
- **人群数据处理**：围绕 NWPU-Crowd 点标注，保留 COCO 与 WiderFace 方向的转换 Notebook，以及密度图生成 Notebook。
- **几何与可视化辅助**：包含边界框交叠计算、图像转视频脚本和评估相关代码。

这些目录展示了从原始标注到训练输入的连接工作。不同脚本对应不同输入约定，使用时需要核对类别映射、图像尺寸和路径。

## 从一个工具开始

例如，LabelMe 转换工具的入口位于独立目录：

```bash
cd labelme2coco
python labelme2coco.py
```

执行前先检查脚本末尾的输入、输出及类别设置，并用少量自己的样本确认转换结果。仓库保留了示例标注，可以用来理解字段关系。

## 当前状态与适用范围

这是一个脚本集合，适合按需阅读、调整和复用。它尚未提供统一安装包，也没有承诺覆盖所有标注形状或类别体系。最近一次代码更新涉及 LabelMe 转换脚本。

文章依据当前代码整理，不把目录名称当作完整能力保证；例如部分子目录只有简短说明，实际使用应以其中的脚本为准。

## 源码与说明

- [readme.md](https://github.com/apanda-xu/tools/blob/f5003ba3cb0f197954f09bfb58c44de59c044f88/readme.md)
- [labelme2coco/labelme2coco.py](https://github.com/apanda-xu/tools/blob/f5003ba3cb0f197954f09bfb58c44de59c044f88/labelme2coco/labelme2coco.py)
- [labelimg2coco/readme.md](https://github.com/apanda-xu/tools/blob/f5003ba3cb0f197954f09bfb58c44de59c044f88/labelimg2coco/readme.md)
- [bbox/OverlapAndIoU.py](https://github.com/apanda-xu/tools/blob/f5003ba3cb0f197954f09bfb58c44de59c044f88/bbox/OverlapAndIoU.py)
- [nwpu-crowd2widerface/README.md](https://github.com/apanda-xu/tools/blob/f5003ba3cb0f197954f09bfb58c44de59c044f88/nwpu-crowd2widerface/README.md)
