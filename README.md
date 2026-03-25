# TODO Board Web

一个轻量的本地任务看板（Kanban）示例项目，支持：

- 任务新建、编辑、删除、移动
- 列管理（新增、重命名、删除）
- 搜索与筛选
- 列内排序（优先级 / 创建时间 / 截止日期）
- 本地导入导出与状态修复
- 可访问性增强（弹窗焦点管理、键盘操作）
- 压力测试与性能基线回归检查

## 快速开始

```bash
npm install
npm run start
```

启动后默认在 `http://localhost:5173` 访问。

## 运行测试

```bash
npm test
```

仅运行性能测试：

```bash
npx vitest run tests/perf.stress.test.js
```

## 目录说明

- `src/`：源代码
- `dist/`：分发版本
- `tests/`：自动化测试
- `docs/superpowers/`：设计与实现文档

## 备注

- 本项目使用 Vitest 进行测试。
- 性能基线配置在 `tests/perf.baseline.json`。
