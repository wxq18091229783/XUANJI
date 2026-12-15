import { selectPlazaCatalog } from '@shared/agent/expertCatalog';
import { createExpertCatalogFixture } from '@shared/agent/expertCatalogFixture';
import { expect, test } from 'vitest';

import { filterExperts } from './catalog';

test('plaza omits excluded experts from search and mixed recommendations', () => {
  const source = createExpertCatalogFixture();
  const ids = ['legal', 'content', 'learning', 'design', 'research', 'engineering', 'office', 'future'];
  source.categories = ids.map(id => ({ id, label: { zh: id, en: id } }));
  source.experts = ids.map(id => ({ ...source.experts[0], id, category: id, name: id }));
  source.scenarios = [
    { ...source.scenarios[0], expertIds: ['content', 'research'] },
    { ...source.scenarios[0], id: 'hidden', expertIds: ['future', 'legal'] },
  ];

  const visible = selectPlazaCatalog(source);
  expect(visible.categories.map(item => item.id)).toEqual(['office', 'engineering', 'research', 'learning', 'design']);
  expect(visible.experts).toHaveLength(5);
  expect(filterExperts(visible.experts, 'legal', null, null)).toEqual([]);
  expect(filterExperts(visible.experts, 'content', null, null)).toEqual([]);
  expect(visible.scenarios.map(item => item.expertIds)).toEqual([['research']]);
  expect(source.scenarios[0].expertIds).toEqual(['content', 'research']);
  expect(source.experts).toHaveLength(8);
});
