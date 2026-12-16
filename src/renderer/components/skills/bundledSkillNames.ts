import { CoreSkillId } from '../../../shared/skills/constants';
import type { LocalizedText, Skill } from '../../types/skill';

/**
 * Localized display names for the skills bundled with the app
 * (the ones listed in SKILLs/skills.config.json).
 *
 * These names remain available offline. Server `displayName` metadata takes
 * precedence — see `skillService.getLocalizedSkillName()`.
 *
 * When adding a bundled skill, add its display name here too; a missing entry
 * only means the prettified English name is shown.
 */
export const BUNDLED_SKILL_DISPLAY_NAMES: Record<string, LocalizedText> = {
  'baidu-drive': { zh: '百度网盘', en: 'Baidu Netdisk' },
  'canvas-design': { zh: '画布设计', en: 'Canvas Design' },
  'connector-dingtalk': { zh: '钉钉', en: 'DingTalk' },
  'connector-feishu': { zh: '飞书', en: 'Feishu' },
  'connector-github': { zh: 'GitHub', en: 'GitHub' },
  'connector-wecom': { zh: '企业微信', en: 'WeCom' },
  'create-plan': { zh: '计划生成', en: 'Create Plan' },
  'docx': { zh: 'Word 文档处理', en: 'Word Documents' },
  'frontend-design': { zh: '前端页面设计', en: 'Frontend Design' },
  'imap-smtp-email': { zh: '邮件收发', en: 'Email (IMAP/SMTP)' },
  'lobsterai-image-processing': { zh: '图片处理', en: 'Image Processing' },
  'pdf': { zh: 'PDF 处理', en: 'PDF Toolkit' },
  'pkulaw': { zh: '北大法宝', en: 'PKULaw' },
  'playwright': { zh: 'Playwright 自动化', en: 'Playwright' },
  'pptx': { zh: 'PPT 制作', en: 'PowerPoint Slides' },
  'skill-creator': { zh: '技能创建', en: 'Skill Creator' },
  'web-search': { zh: '联网搜索', en: 'Web Search' },
  'xlsx': { zh: '表格处理', en: 'Excel Spreadsheets' },
};

// Standalone skills shipped with the app. Native web search and connector helpers have no skill cards.
export const BUNDLED_SKILL_DESCRIPTIONS: Record<string, LocalizedText> = {
  [CoreSkillId.Docx]: {
    zh: '创建、编辑和分析 Word 文档，整理排版、目录、表格与修订批注。',
    en: 'Create and edit Word documents, format tables and contents, and review tracked changes and comments.',
  },
  [CoreSkillId.Xlsx]: {
    zh: '整理和分析 Excel 或 CSV 数据，编写公式，校验计算结果。',
    en: 'Organize Excel and CSV data, write formulas and check calculations.',
  },
  [CoreSkillId.Pptx]: {
    zh: '将现有材料制作成可编辑的演示文稿，调整版式、图表和讲稿。',
    en: 'Turn source material into editable slides and refine layouts, charts and speaker notes.',
  },
  [CoreSkillId.Pdf]: {
    zh: '提取 PDF 中的文字和表格，创建、合并或拆分 PDF 文件。',
    en: 'Extract text and tables from PDFs, create documents, and merge or split files.',
  },
  [CoreSkillId.ImageProcessing]: {
    zh: '增强画质、修复老照片、去除背景，导出透明图片。',
    en: 'Enhance images, restore old photos and remove backgrounds for transparent exports.',
  },
  playwright: {
    zh: '自动操作浏览器，打开网页、填写表单、截图并检查操作结果。',
    en: 'Automate browser navigation, fill in forms, take screenshots and check results.',
  },
  'create-plan': {
    zh: '将开发任务拆成具体步骤，列出需要修改的内容和验证方法。',
    en: 'Break a development task into concrete steps and outline how to verify the changes.',
  },
  'canvas-design': {
    zh: '设计海报、插图和其他静态画面，导出 PNG 或 PDF 文件。',
    en: 'Design posters, illustrations and other artwork and export them as PNG or PDF files.',
  },
  [CoreSkillId.FrontendDesign]: {
    zh: '设计并实现网页、应用界面和可复用的前端组件。',
    en: 'Design and build websites, application interfaces and reusable frontend components.',
  },
  [CoreSkillId.Email]: {
    zh: '通过 IMAP 和 SMTP 收发邮件，搜索、阅读并整理邮件内容。',
    en: 'Read, search, organize and send email using IMAP and SMTP.',
  },
  [CoreSkillId.SkillCreator]: {
    zh: '创建和修改技能，编写测试用例，评估技能的执行效果。',
    en: 'Create and refine skills, write test cases and evaluate how well each skill performs.',
  },
};

export function isBundledSkill(skill: Pick<Skill, 'id' | 'isBuiltIn'>): boolean {
  return skill.isBuiltIn && Object.prototype.hasOwnProperty.call(BUNDLED_SKILL_DESCRIPTIONS, skill.id);
}

/**
 * Offline names for formerly bundled skills retained in user data after upgrades
 * or managed by optional Kits. This compatibility map does not determine which
 * skills are currently built in.
 */
export const LEGACY_BUNDLED_SKILL_DISPLAY_NAMES: Record<string, LocalizedText> = {
  'article-writer': { zh: '长文写作', en: 'Article Writer' },
  'content-planner': { zh: '内容规划', en: 'Content Planner' },
  'daily-trending': { zh: '每日热点', en: 'Daily Trending' },
  'develop-web-game': { zh: '网页游戏开发', en: 'Web Game Development' },
  'local-tools': { zh: '本地工具', en: 'Local Tools' },
  'remotion': { zh: '程序化视频', en: 'Programmatic Video' },
  'seedance': { zh: 'Seedance 视频生成', en: 'Seedance' },
  'seedream': { zh: 'Seedream 图像生成', en: 'Seedream' },
  'skill-vetter': { zh: '技能安全审查', en: 'Skill Vetter' },
  'skin-creator': { zh: '皮肤创建', en: 'Skin Creator' },
  'stock-analyzer': { zh: '股票分析', en: 'Stock Analyzer' },
  'stock-announcements': { zh: '上市公司公告', en: 'Stock Announcements' },
  'stock-explorer': { zh: '行情浏览', en: 'Stock Explorer' },
  'technology-news-search': { zh: '科技新闻检索', en: 'Tech News Search' },
  'weather': { zh: '天气查询', en: 'Weather' },
  'youdaonote': { zh: '有道云笔记', en: 'Youdao Note' },
};
