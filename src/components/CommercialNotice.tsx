import { ArrowUpRight, Sparkle, X } from '@phosphor-icons/react';
import { commercialCopy } from '../i18n/commercial.ts';
import { interpolate, languageTags, type Language } from '../i18n/language.ts';
import { commercialContextCopy } from '../i18n/commercialContext.ts';
import { commercialFeatureIssue, commercialUsageReset, nextCommercialPlan, useCommercialExperience, type CommercialIssue } from '../lib/commercialExperience.ts';
import './CommercialNotice.css';

export default function CommercialNotice({ issue, language, dismiss }: {
  issue: CommercialIssue;
  language: Language;
  dismiss?: () => void;
}) {
  const experience = useCommercialExperience();
  const status = experience?.resource.status === 'ready' ? experience.resource.value : undefined;
  if (experience?.resource.status === 'disabled' || (issue.provisional && status && !commercialFeatureIssue(status, issue))) return null;
  const copy = commercialContextCopy[language];
  const upgrade = nextCommercialPlan(issue, status);
  const reset = commercialUsageReset(issue, status);
  const resetDate = reset === undefined ? null : new Date(reset);
  const date = resetDate && Number.isFinite(resetDate.getTime()) ? new Intl.DateTimeFormat(languageTags[language], {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short',
  }).format(resetDate) : null;
  const feature = copy.features[issue.feature];
  const alternative = issue.feature === 'dictation' && status?.entitlements.capabilities.coach === false
    ? copy.alternatives.coach : copy.alternatives[issue.feature];
  const title = issue.code === 'commercial_feature_unavailable'
    ? interpolate(copy.requiresPlan, { feature })
    : issue.code === 'commercial_modality_limit' && issue.modality && issue.modality !== 'text'
      ? copy.modalityLimit[issue.modality] : commercialCopy[language].errors[issue.code];
  return <aside className="commercial-context" data-commercial-issue={issue.code}>
    <div className="commercial-context-icon"><Sparkle size={17} aria-hidden="true" /></div>
    <div className="commercial-context-body">
      <div role="status">
        <p className="commercial-context-title">{title}</p>
        {date && resetDate && <p>{copy.availableAgain} <time dateTime={resetDate.toISOString()}>{date}</time></p>}
        {issue.code === 'commercial_modality_limit' && issue.modality && issue.modality !== 'text' &&
          <p>{copy.modalityAlternative[issue.modality]}</p>}
        {issue.code === 'commercial_feature_unavailable' && <p>{alternative}</p>}
      </div>
      {upgrade && experience && <button type="button" className="commercial-context-link" onClick={experience.openPlans}>
        {interpolate(copy.compare, { plan: commercialCopy[language].plans[upgrade] })} <ArrowUpRight size={15} aria-hidden="true" />
      </button>}
    </div>
    {dismiss && <button type="button" className="commercial-context-dismiss" onClick={dismiss} aria-label={copy.dismiss}>
      <X size={18} aria-hidden="true" />
    </button>}
  </aside>;
}
