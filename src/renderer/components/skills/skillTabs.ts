/** Stable tab IDs used by skill analytics and legacy layouts. */
export const SkillTab = {
  Mine: 'mine',
  Marketplace: 'marketplace',
  BuiltIn: 'builtIn',
} as const;
export type SkillTab = typeof SkillTab[keyof typeof SkillTab];
