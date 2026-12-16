import { XCircleIcon as XCircleIconSolid } from '@heroicons/react/20/solid';
import {
  ExclamationTriangleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDispatch, useSelector } from 'react-redux';

import { CoreSkillId } from '../../../shared/skills/constants';
import { i18nService } from '../../services/i18n';
import { skillService } from '../../services/skill';
import { RootState } from '../../store';
import { setSkills } from '../../store/slices/skillSlice';
import { Skill } from '../../types/skill';
import CardToggle from '../common/CardToggle';
import ManagementSearchHeader from '../common/ManagementSearchHeader';
import { MANAGEMENT_BODY_TEXT, MANAGEMENT_META_TEXT, MANAGEMENT_TITLE_TEXT } from '../common/managementTypography';
import Modal from '../common/Modal';
import ContextCleanupBanner from '../cowork/ContextCleanupBanner';
import ErrorMessage from '../ErrorMessage';
import SearchIcon from '../icons/SearchIcon';
import { getInstalledSkillAnalyticsParams, reportSkillAction } from './analytics';
import { isBundledSkill } from './bundledSkillNames';
import SkillIconTile from './SkillIconTile';
import { SKILL_LOAD_ISSUE_I18N_KEYS } from './skillLoadIssue';
import { normalizeSkillSearchQuery } from './skillSearchLayout';
import { SkillTab } from './skillTabs';

const SKILL_DETAIL_USE_CLASS =
  'inline-flex h-8 flex-shrink-0 items-center gap-1.5 rounded-full bg-action px-5 '
  + `${MANAGEMENT_BODY_TEXT} font-semibold text-action-foreground transition-colors hover:bg-action-hover `
  + 'disabled:cursor-not-allowed disabled:opacity-50';

interface SkillsManagerProps {
  readOnly?: boolean;
  onCreateByChat?: () => void;
  /** Opens a new conversation with this skill pre-selected. */
  onUseSkill?: (skillId: string) => void;
}

const SkillsManager: React.FC<SkillsManagerProps> = ({ readOnly, onCreateByChat, onUseSkill }) => {
  const dispatch = useDispatch();
  const skills = useSelector((state: RootState) => state.skill.skills);

  const [skillSearchQuery, setSkillSearchQuery] = useState('');
  const [skillActionError, setSkillActionError] = useState('');
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);
  const builtInSkills = useMemo(() => skills.filter(isBundledSkill), [skills]);
  const selectedSkill = builtInSkills.find(skill => skill.id === selectedSkillId);

  useEffect(() => {
    let isActive = true;
    const loadSkills = async () => {
      const loadedSkills = await skillService.loadSkills();
      if (!isActive) return;
      dispatch(setSkills(loadedSkills));
    };
    loadSkills();

    const unsubscribe = skillService.onSkillsChanged(loadSkills);

    return () => {
      isActive = false;
      unsubscribe();
    };
  }, [dispatch]);

  useEffect(() => {
    if (!selectedSkill) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedSkillId(null);
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('keydown', handleEscape);
    };
  }, [selectedSkill]);

  const filteredSkills = useMemo(() => {
    const query = normalizeSkillSearchQuery(skillSearchQuery);
    if (!query) return builtInSkills;
    return builtInSkills.filter(skill => skill.name.toLowerCase().includes(query)
      || skillService.getLocalizedSkillName(skill.id, skill.name).toLowerCase().includes(query)
      || skillService.getLocalizedSkillDescription(skill.id, skill.name, skill.description).toLowerCase().includes(query));
  }, [builtInSkills, skillSearchQuery]);
  const searchResultCount = filteredSkills.length;

  useEffect(() => {
    const query = skillSearchQuery.trim();
    if (!query) return undefined;
    const timer = window.setTimeout(() => {
      reportSkillAction('search', {
        source: 'skills_manager',
        activeTab: SkillTab.BuiltIn,
        searchKeywordLength: query.length,
        resultCount: searchResultCount,
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [searchResultCount, skillSearchQuery]);

  const formatSkillDate = (timestamp: number) => {
    const date = new Date(timestamp);
    const locale = i18nService.getLanguage() === 'zh' ? 'zh-CN' : 'en-US';
    return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(date);
  };

  const handleToggleSkill = async (skillId: string) => {
    const targetSkill = builtInSkills.find(skill => skill.id === skillId);
    if (!targetSkill || targetSkill.canDisable === false) return;
    const targetEnabled = !targetSkill.enabled;
    reportSkillAction('toggle_enabled', {
      source: 'skills_manager',
      activeTab: SkillTab.BuiltIn,
      targetEnabled,
      ...getInstalledSkillAnalyticsParams(targetSkill),
    });
    try {
      const updatedSkills = await skillService.setSkillEnabled(skillId, targetEnabled);
      dispatch(setSkills(updatedSkills));
      setSkillActionError('');
      reportSkillAction('toggle_enabled_success', {
        source: 'skills_manager',
        activeTab: SkillTab.BuiltIn,
        targetEnabled,
        result: 'success',
        ...getInstalledSkillAnalyticsParams(targetSkill),
      });
    } catch (error) {
      setSkillActionError(error instanceof Error ? error.message : i18nService.t('skillUpdateFailed'));
      reportSkillAction('toggle_enabled_failed', {
        source: 'skills_manager',
        activeTab: SkillTab.BuiltIn,
        targetEnabled,
        result: 'failed',
        errorCode: 'toggle_failed',
        ...getInstalledSkillAnalyticsParams(targetSkill),
      });
    }
  };

  const handleUseSkill = (skill: Skill) => {
    reportSkillAction('use_skill', {
      source: 'skills_manager',
      activeTab: SkillTab.BuiltIn,
      ...getInstalledSkillAnalyticsParams(skill),
    });
    setSelectedSkillId(null);
    if (skill.id === CoreSkillId.SkillCreator && onCreateByChat) {
      onCreateByChat();
      return;
    }
    onUseSkill?.(skill.id);
  };

  const getInstalledSkillStats = (skill: Skill): Array<{ label: string; value: string }> => {
    const stats: Array<{ label: string; value: string }> = [
      { label: i18nService.t('skillDetailSource'), value: i18nService.t('skillOriginBuiltIn') },
    ];
    if (skill.version) {
      stats.push({ label: i18nService.t('skillDetailVersion'), value: `v${skill.version}` });
    }
    stats.push({ label: i18nService.t('skillDetailUpdated'), value: formatSkillDate(skill.updatedAt) });
    return stats;
  };

  const renderInstalledSkillCard = (skill: Skill) => {
    const openInstalledDetail = () => {
      reportSkillAction('open_installed_detail', {
        source: 'skills_manager',
        activeTab: SkillTab.BuiltIn,
        resultCount: filteredSkills.length,
        ...getInstalledSkillAnalyticsParams(skill),
      });
      setSelectedSkillId(skill.id);
    };
    const displayName = skillService.getLocalizedSkillName(skill.id, skill.name);
    const isAlwaysEnabled = skill.canDisable === false;
    return (
      <div
        key={skill.id}
        role="button"
        tabIndex={0}
        className="group flex flex-col cursor-pointer rounded-2xl border border-border bg-surface p-4 transition-colors hover:bg-surface-raised/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        onClick={openInstalledDetail}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openInstalledDetail();
          }
        }}
      >
        {/* Single-line title keeps every card the same shape; the raw id is
            reference material and lives in the detail dialog. */}
        <div className="mb-3 flex items-center gap-2.5">
          <SkillIconTile icon={skillService.getSkillIcon(skill.id)} />
          <div className={`min-w-0 flex-1 truncate ${MANAGEMENT_TITLE_TEXT} font-semibold leading-snug text-foreground`}>
            {displayName}
          </div>
          <div className="flex flex-shrink-0 items-center gap-1">
            {isAlwaysEnabled ? (
              <span className="rounded-full bg-surface-raised px-2 py-0.5 text-[11px] font-medium text-secondary">
                {i18nService.t('skillAlwaysEnabled')}
              </span>
            ) : (
              <CardToggle
                isOn={skill.enabled}
                label={i18nService.t(skill.enabled ? 'disable' : 'enable')}
                disabled={readOnly}
                onToggle={() => handleToggleSkill(skill.id)}
              />
            )}
          </div>
        </div>

        <p className="mb-3 line-clamp-2 min-h-[2.6em] text-xs leading-relaxed text-secondary">
          {skillService.getLocalizedSkillDescription(skill.id, skill.name, skill.description)}
        </p>

        <div className={`mt-auto flex items-center justify-between gap-2 ${MANAGEMENT_META_TEXT} text-muted`}>
          <div className="flex min-w-0 items-center gap-1.5">
            {skill.isOfficial && (
              <span className="rounded bg-surface-raised px-1.5 py-0.5 font-medium">
                {i18nService.t('official')}
              </span>
            )}
            {/* The agent skips this skill even though it is enabled here; the
                detail dialog explains why. */}
            {skill.loadIssue && (
              <span
                className="flex-shrink-0 rounded bg-amber-500/10 px-1.5 py-0.5 font-medium text-amber-600 dark:text-amber-400"
                title={i18nService.t(SKILL_LOAD_ISSUE_I18N_KEYS[skill.loadIssue].detail)}
              >
                {i18nService.t(SKILL_LOAD_ISSUE_I18N_KEYS[skill.loadIssue].label)}
              </span>
            )}
            <span className="truncate">{formatSkillDate(skill.updatedAt)}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {skillActionError && (
        <ErrorMessage
          message={skillActionError}
          onClose={() => setSkillActionError('')}
        />
      )}

      <div
        data-skin-management-toolbar="true"
        className="sticky top-0 z-10 space-y-3 bg-background pb-2"
      >
        <ManagementSearchHeader description={i18nService.t('skillsDescription')}>
          <div className="management-search-header__search relative min-w-0">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-secondary" />
            <input
              type="text"
              placeholder={i18nService.t('searchSkills')}
              aria-label={i18nService.t('searchSkills')}
              value={skillSearchQuery}
              onChange={(e) => setSkillSearchQuery(e.target.value)}
              className="h-9 w-full pl-9 pr-8 text-sm rounded-xl bg-surface text-foreground placeholder-secondary border border-border focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {skillSearchQuery && (
              <button
                type="button"
                aria-label={i18nService.t('clearSearch')}
                onClick={() => {
                  reportSkillAction('clear_search', {
                    source: 'skills_manager',
                    activeTab: SkillTab.BuiltIn,
                    searchKeywordLength: skillSearchQuery.trim().length,
                    resultCount: searchResultCount,
                  });
                  setSkillSearchQuery('');
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-secondary hover:text-primary transition-colors"
              >
                <XCircleIconSolid className="h-4 w-4" />
              </button>
            )}
          </div>
        </ManagementSearchHeader>

        {!readOnly && <ContextCleanupBanner className="mb-3" />}

        <h2 className="flex items-center gap-2 border-b border-border pb-2 text-sm font-semibold text-foreground">
          {i18nService.t('skillGroupBuiltIn')}
          <span className="rounded-full bg-surface-raised px-1.5 py-0.5 text-xs text-secondary">{searchResultCount}</span>
        </h2>
      </div>

      {filteredSkills.length === 0 ? (
        <div className="text-center py-8 text-sm text-secondary">
          {i18nService.t('noSkillsAvailable')}
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
          {filteredSkills.map(renderInstalledSkillCard)}
        </div>
      )}

      {selectedSkill && createPortal(
        <Modal
          onClose={() => {
            reportSkillAction('close_installed_detail', {
              source: 'skills_manager',
              activeTab: SkillTab.BuiltIn,
              ...getInstalledSkillAnalyticsParams(selectedSkill),
            });
            setSelectedSkillId(null);
          }}
          overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
          className="mx-4 flex max-h-[85vh] w-full max-w-md flex-col rounded-2xl border border-border bg-surface shadow-2xl"
        >
            <div className="relative flex-shrink-0 px-6 pb-4 pt-6">
              <button
                type="button"
                onClick={() => {
                  reportSkillAction('close_installed_detail', {
                    source: 'skills_manager',
                    activeTab: SkillTab.BuiltIn,
                    ...getInstalledSkillAnalyticsParams(selectedSkill),
                  });
                  setSelectedSkillId(null);
                }}
                aria-label={i18nService.t('close')}
                className="absolute right-4 top-4 rounded-lg p-1.5 text-secondary transition-colors hover:bg-surface-raised hover:text-foreground"
              >
                <XMarkIcon className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-3.5 pr-9">
                <SkillIconTile
                  icon={skillService.getSkillIcon(selectedSkill.id)}
                  className="h-14 w-14 rounded-2xl"
                  iconClassName="h-7 w-7"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-base font-semibold leading-tight text-foreground">
                    {skillService.getLocalizedSkillName(selectedSkill.id, selectedSkill.name)}
                  </div>
                </div>
                {onUseSkill && selectedSkill.enabled && selectedSkill.userInvocable !== false && (
                  <button
                    type="button"
                    onClick={() => handleUseSkill(selectedSkill)}
                    className={SKILL_DETAIL_USE_CLASS}
                  >
                    {i18nService.t('skillUse')}
                  </button>
                )}
              </div>
            </div>

            {(() => {
              const stats = getInstalledSkillStats(selectedSkill);
              if (stats.length === 0) return null;
              return (
                <div className="flex flex-shrink-0 border-y border-border">
                  {stats.map((stat, index) => (
                    <div
                      key={stat.label}
                      className={`flex-1 px-6 py-3 text-center ${index > 0 ? 'border-l border-border' : ''}`}
                    >
                      <div className={`${MANAGEMENT_META_TEXT} font-medium uppercase tracking-wide text-muted`}>
                        {stat.label}
                      </div>
                      <div className={`mt-1 truncate ${MANAGEMENT_BODY_TEXT} font-semibold text-foreground`}>
                        {stat.value}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
              {selectedSkill.loadIssue && (
                <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs leading-5 text-amber-700 dark:text-amber-300">
                  <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <span>{i18nService.t(SKILL_LOAD_ISSUE_I18N_KEYS[selectedSkill.loadIssue].detail)}</span>
                </div>
              )}
              <h3 className={`mb-2 ${MANAGEMENT_BODY_TEXT} font-semibold text-foreground`}>
                {i18nService.t('skillDetailAbout')}
              </h3>
              <p className={`whitespace-pre-wrap break-words ${MANAGEMENT_TITLE_TEXT} leading-relaxed text-secondary`}>
                {skillService.getLocalizedSkillDescription(selectedSkill.id, selectedSkill.name, selectedSkill.description)}
              </p>

              <h3 className={`mb-2 mt-5 ${MANAGEMENT_BODY_TEXT} font-semibold text-foreground`}>
                {i18nService.t('skillDetailInfo')}
              </h3>
              <div className="space-y-2">
                <div className="flex items-start text-xs">
                  <span className="w-20 flex-shrink-0 text-secondary">{i18nService.t('skillDetailId')}</span>
                  <span className="min-w-0 break-all font-mono text-foreground">{selectedSkill.name}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-shrink-0 items-center justify-between gap-3 border-t border-border px-6 py-3">
              {selectedSkill.canDisable === false ? (
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-surface-raised px-2.5 py-1 text-xs font-medium text-secondary">
                    {i18nService.t('skillAlwaysEnabled')}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2.5">
                  <span className={`${MANAGEMENT_BODY_TEXT} text-secondary`}>{i18nService.t('enable')}</span>
                  <CardToggle
                    isOn={selectedSkill.enabled}
                    label={i18nService.t(selectedSkill.enabled ? 'disable' : 'enable')}
                    disabled={readOnly}
                    onToggle={() => handleToggleSkill(selectedSkill.id)}
                  />
                </div>
              )}
            </div>
        </Modal>
      , document.body)}
    </div>
  );
};

export default SkillsManager;
