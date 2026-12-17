'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { experts } = require('../../src/main/libs/bundledExperts.json');
const { defaults } = require('../../SKILLs/skills.config.json');
const lock = require('./wheels.lock.json');

const skills = {
  docx: ['Word', 'python-docx、lxml、defusedxml、six', '可读写文档。转 PDF 和版面预览需另配 LibreOffice 等工具'],
  xlsx: ['Excel', 'openpyxl、pandas、NumPy、XlsxWriter、xlrd、Matplotlib', '可读写、分析和绘图。无头重算需 LibreOffice'],
  pptx: ['PPT', 'python-pptx、Pillow、Playwright、Chromium，客户端内置 PptxGenJS 和 sharp', '可编辑幻灯片。整稿缩略图需 LibreOffice 和 Poppler'],
  pdf: ['PDF', 'pypdf、pdfplumber、ReportLab、pypdfium2、Pillow', '文本、表格、表单、合并与转图可用。扫描件 OCR 需 Tesseract 和语言包'],
  playwright: ['网页操作', 'Playwright CLI、Chromium 无头浏览器、客户端 Node 运行时', '本地网页可用。访问内网或外网须能连接目标服务'],
  'web-search': ['联网检索', '搜索服务及其数据源', '断网不可检索。可提供本地材料供模型处理'],
  'create-plan': ['计划', '技能指令', '本地规划可用'],
  'frontend-design': ['前端设计', '技能指令、客户端 Node 运行时', '本地代码可生成。具体项目需另外准备其依赖和资源'],
  'canvas-design': ['画布设计', 'Pillow、ReportLab、Matplotlib、内置字体', '可生成图像和 PDF。中文排版需可用的中文字体'],
};
const ids = [...new Set(experts.flatMap(expert => expert.skillIds))];
const rows = ['# 璇玑预置专家离线依赖核对表', '',
  `按本地目录核对 ${experts.length} 位专家、${ids.length} 项绑定技能。表中列出各技能的常用途径和限制。专家还需要能调用工具的本地模型。`, '',
  '## 技能与依赖', '', '| 技能 | 绑定人数 | 主要依赖 | 离线使用范围 |', '|---|---:|---|---|'];
for (const id of ids) {
  if (!skills[id] || !defaults[id]?.enabled || !fs.existsSync(path.resolve(__dirname, '../../SKILLs', id, 'SKILL.md'))) {
    throw new Error(`Check skill ${id} before release`);
  }
  const [name, libraries, note] = skills[id];
  rows.push(`| ${name} | ${experts.filter(e => e.skillIds.includes(id)).length} | ${libraries} | ${note} |`);
}
rows.push('', '## 每位专家的绑定情况', '', '| 专家 | 关联技能 | 外部数据要求 |', '|---|---|---|');
for (const { name, skillIds } of experts) {
  const note = skillIds.includes('web-search') ? '实时检索需要联网' : skillIds.includes('playwright') ? '网页需本地或网络可达' : '根据任务提供材料';
  rows.push(`| ${name} | ${skillIds.map(id => skills[id][0]).join('、') || '未绑定技能'} | ${note} |`);
}
const packages = new Map(Object.keys(lock).map(file => file.split('-').slice(0, 2)));
rows.push('', '## 每个平台随附的 Python 包', '', `共 ${packages.size} 项，含间接依赖。两个平台分别使用匹配自身架构的二进制包。`, '', '| 包名 | 版本 |', '|---|---|');
for (const [name, version] of packages) rows.push(`| ${name.replaceAll('_', '-')} | ${version} |`);
const out = path.resolve(__dirname, '../../release/expert-deps');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, '专家依赖核对表.md'), rows.join('\n') + '\n');
fs.copyFileSync(path.join(__dirname, 'README.md'), path.join(out, '安装与使用说明.txt'));
