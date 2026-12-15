import { describe, expect, test } from 'vitest';

import {
  BUILTIN_SHOWCASE_CATALOGS,
  getAllBuiltinShowcaseExamples,
  getBuiltinShowcaseExamples,
  getRecommendedShowcaseExamples,
} from './catalogs';
import { HOME_SHOWCASE_EXPLORE_TAB_ORDER, HOME_SHOWCASE_PRIMARY_ORDER, HomeShowcaseCategoryId } from './constants';
import { homeShowcaseTranslations } from './copy';

describe('homeShowcase catalogs and translations', () => {
  test('provides unique bilingual remixable examples for each built-in vertical', () => {
    const categories = [
      HomeShowcaseCategoryId.DeepResearch,
      HomeShowcaseCategoryId.Pptx,
      HomeShowcaseCategoryId.DataAnalysis,
      HomeShowcaseCategoryId.DocWriting,
      HomeShowcaseCategoryId.Website,
    ] as const;

    const allIds = new Set<string>();
    for (const categoryId of categories) {
      const entry = BUILTIN_SHOWCASE_CATALOGS[categoryId];
      expect(entry.examples.length).toBeGreaterThan(0);
      const validFilterIds = new Set(entry.filters.map(f => f.id));

      for (const example of entry.examples) {
        expect(allIds.has(example.id)).toBe(false);
        allIds.add(example.id);
        expect(example.categoryId).toBe(categoryId);
        expect(validFilterIds.has(example.filterTag)).toBe(true);
        expect(example.title.zh.trim()).not.toBe('');
        expect(example.title.en.trim()).not.toBe('');
        expect(example.demoPrompt.zh.trim()).not.toBe('');
        expect(example.demoPrompt.en.trim()).not.toBe('');
        expect(example.customPromptTemplate.zh).toContain('{{input}}');
        expect(example.customPromptTemplate.en).toContain('{{input}}');
      }
    }
  });

  test('keeps the same curated examples across the homepage, recommendations and browse-all', () => {
    expect(HOME_SHOWCASE_PRIMARY_ORDER).toContain(HomeShowcaseCategoryId.ImageCreation);
    expect(HOME_SHOWCASE_PRIMARY_ORDER).not.toContain(HomeShowcaseCategoryId.DeepResearch);
    expect(HOME_SHOWCASE_EXPLORE_TAB_ORDER).not.toContain(HomeShowcaseCategoryId.DeepResearch);
    const data = BUILTIN_SHOWCASE_CATALOGS[HomeShowcaseCategoryId.DataAnalysis];
    const web = BUILTIN_SHOWCASE_CATALOGS[HomeShowcaseCategoryId.Website];
    expect(data.filters.map(item => item.label.zh)).toEqual(['表格效率']);
    expect(web.filters.map(item => item.label.zh)).toEqual(['实用小工具']);
    expect(data.examples).toHaveLength(2);
    expect(web.examples).toHaveLength(2);
    for (const examples of [getRecommendedShowcaseExamples(), getAllBuiltinShowcaseExamples()]) {
      expect(examples.some(item => item.categoryId === HomeShowcaseCategoryId.DeepResearch)).toBe(false);
      for (const entry of [data, web]) {
        expect(examples.filter(item => item.categoryId === entry.categoryId)).toEqual(entry.examples);
      }
    }
  });

  test('bundles real sample datasets for every data analysis example and hybrid local research', () => {
    const dataExamples = getBuiltinShowcaseExamples(HomeShowcaseCategoryId.DataAnalysis);
    for (const example of dataExamples) {
      expect(example.sampleFiles?.length ?? 0).toBeGreaterThan(0);
      expect(example.sampleFiles?.[0]?.content.trim().length ?? 0).toBeGreaterThan(40);
    }

    const hybridResearch = getBuiltinShowcaseExamples(HomeShowcaseCategoryId.DeepResearch)
      .find(item => item.id === 'research-hybrid-local');
    expect(hybridResearch?.sampleFiles?.[0]?.name).toContain('.md');
  });

  test('filters examples cleanly by tag', () => {
    const makeover = getBuiltinShowcaseExamples(HomeShowcaseCategoryId.Pptx, 'makeover');
    expect(makeover).toHaveLength(1);
    expect(makeover[0]?.id).toBe('ppt-tpl-makeover');

    const allPpt = getBuiltinShowcaseExamples(HomeShowcaseCategoryId.Pptx, 'all');
    expect(allPpt).toHaveLength(8);
  });

  test('keeps zh and en translation keys strictly in sync', () => {
    const zhKeys = Object.keys(homeShowcaseTranslations.zh).sort();
    const enKeys = Object.keys(homeShowcaseTranslations.en).sort();
    expect(zhKeys).toEqual(enKeys);
  });
});
