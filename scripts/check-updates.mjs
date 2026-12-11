import { writeFile } from 'node:fs/promises';
import { readProjects, inspect } from './lib/repositories.mjs';

const args = process.argv.slice(2);
if (args.length && !(args.length === 2 && args[0] === '--report')) throw new Error('Usage: npm run check:updates -- [--report output.md]');
const destination = args[1] || 'update-report.md';
const rows = [];
for (const project of await readProjects()) {
  const result = await inspect(project);
  const labels = { current: '文章对应版本未变化', changed: '有新提交，待核读', unavailable: '当前不可公开读取，需撤下', 'branch-unavailable': '跟踪分支不可读，需核对' };
  const comparison = result.state === 'changed' ? `[查看变化](https://github.com/${project.repo}/compare/${project.sourceSha}...${result.sha})` : '—';
  rows.push(`| ${project.repo} | ${labels[result.state]} | ${comparison} |`);
  console.log(`${project.repo}: ${labels[result.state]}`);
}
await writeFile(destination, `# 公开项目更新检查\n\n检查时间：${new Date().toISOString()}。本工具只读，不修改文章、基准提交或 Git 历史。\n\n| 项目 | 状态 | 差异 |\n| --- | --- | --- |\n${rows.join('\n')}\n`, 'utf8');
console.log(`Report: ${destination}`);

