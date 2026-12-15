import { type ExpertCatalog, ExpertScenarioAccent, type LocalizedExpertText, type PresetAgent } from '@shared/agent/presets';

export const LEARNING_CATEGORY_ID = 'learning';
const PLAZA_CATEGORIES = ['office', 'engineering', 'research', LEARNING_CATEGORY_ID, 'design', 'legal'] as const;

// Scope discovery only. Installed agents and updates still use the full catalog.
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

// Presentation tokens stay local; content and membership come from the catalog.
export const EXPERT_SCENARIO_STYLES: Record<ExpertScenarioAccent, string> = {
  [ExpertScenarioAccent.Teal]: 'from-teal-500/[0.08] to-emerald-500/[0.02]',
  [ExpertScenarioAccent.Orange]: 'from-orange-500/[0.08] to-amber-500/[0.02]',
  [ExpertScenarioAccent.Indigo]: 'from-indigo-500/[0.08] to-blue-500/[0.02]',
  [ExpertScenarioAccent.Stone]: 'from-stone-500/[0.08] to-amber-500/[0.02]',
  [ExpertScenarioAccent.Amber]: 'from-amber-500/[0.08] to-orange-500/[0.02]',
  [ExpertScenarioAccent.Sky]: 'from-sky-500/[0.08] to-indigo-500/[0.02]',
  [ExpertScenarioAccent.Blue]: 'from-blue-500/[0.08] to-sky-500/[0.02]',
  [ExpertScenarioAccent.Violet]: 'from-violet-500/[0.08] to-fuchsia-500/[0.02]',
  [ExpertScenarioAccent.Emerald]: 'from-emerald-500/[0.08] to-teal-500/[0.02]',
  [ExpertScenarioAccent.Rose]: 'from-rose-500/[0.08] to-orange-500/[0.02]',
  [ExpertScenarioAccent.Cyan]: 'from-cyan-500/[0.08] to-blue-500/[0.02]',
};

export function expertText(value: LocalizedExpertText, language: string): string {
  return language === 'en' ? value.en : value.zh;
}

export function filterExperts(presets: PresetAgent[], query: string, category: string | null, tag: string | null): PresetAgent[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return presets.filter(preset => {
    if (category && preset.category !== category) return false;
    if (tag && !preset.tags.some(item => item.zh === tag)) return false;
    const searchable = [preset.name, preset.nameEn, preset.description, preset.descriptionEn,
      ...preset.tags.flatMap(item => [item.zh, item.en])].join(' ').toLocaleLowerCase();
    return terms.every(term => searchable.includes(term));
  });
}
