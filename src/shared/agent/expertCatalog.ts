import { ExpertCategoryId } from './constants';
import type { ExpertCatalog } from './presets';

const PLAZA_CATEGORIES = Object.values(ExpertCategoryId);

export function selectPlazaCatalog(catalog: ExpertCatalog): ExpertCatalog {
  const categories = PLAZA_CATEGORIES.flatMap(id => catalog.categories.filter(category => category.id === id));
  const categoryIds = new Set(categories.map(category => category.id));
  const experts = catalog.experts.filter(expert => categoryIds.has(expert.category));
  const expertIds = new Set(experts.map(expert => expert.id));
  const scenarios = catalog.scenarios
    .map(scenario => ({ ...scenario, expertIds: scenario.expertIds.filter(id => expertIds.has(id)) }))
    .filter(scenario => scenario.expertIds.length > 0);
  return { ...catalog, categories, experts, scenarios };
}
