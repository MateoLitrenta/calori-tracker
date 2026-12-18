import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Barbell, CaretDown, ForkKnife } from '@phosphor-icons/react';
import type { DailyRecordsMap, MealType } from '../types';
import type { DataAction } from '../services/aiService';
import type { RecordedCoachAction } from '../lib/coachActionReview';
import { receiptEntry, recordDate, recordTime } from '../lib/coachRecordPresentation';
import { coach } from '../i18n/coach.ts';
import { formatNumber, interpolate, type Language } from '../i18n/language.ts';
import { mealTypeLabel, workoutActivityLabel } from '../i18n/records.ts';
import { coachMealMacros, type MealMacroKey } from '../lib/mealMacros';
import MealMacroReadout from './MealMacroReadout';

const quantity = (language: Language, value: number) => formatNumber(language, value, { maximumFractionDigits: 20 });

export function ProposalPhoto({ photo, language = 'es' }: { photo: Blob; language?: Language }) {
  const image = useRef<HTMLImageElement>(null);
  useLayoutEffect(() => {
    const url = URL.createObjectURL(photo);
    if (image.current) image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  return <img ref={image} width={80} height={80} className="chat-proposal-photo" alt={coach[language].proposal.photo} />;
}

export function ProposedEntrySummary({ action, reviewed, language = 'es', showMacros = true, macroEdits }: {
  macroEdits?: Partial<Record<MealMacroKey, string>>;
  action: DataAction; reviewed: boolean; language?: Language; showMacros?: boolean;
}) {
  const copy = coach[language].proposal;
  const p = action.payload;
  const meal = action.type === 'add_meal';
  const Icon = meal ? ForkKnife : Barbell;
  return <>
    <p className="chat-proposal-kind"><Icon size={18} aria-hidden="true" />{meal ? mealTypeLabel(language, p.type as MealType) : copy.workout}
      <span className="chat-record-time"><time dateTime={String(p.time)}>{recordTime(String(p.time), language)}</time>{language === 'es' && ' hs'}</span></p>
    <h4 className="chat-proposal-name">{meal ? String(p.name || copy.nameMissing) : workoutActivityLabel(language, String(p.activity))}</h4>
    <dl className="chat-proposal-metrics">
      {!meal && <div><dt>{copy.durationShort}</dt><dd>{quantity(language, p.duration as number)} <span>min</span></dd></div>}
      <div><dt>{copy.energy}</dt><dd>{quantity(language, p.calories as number)} <span>kcal</span></dd></div>
    </dl>
    {meal && showMacros ? <MealMacroReadout language={language} meals={[coachMealMacros(p, action.estimated, macroEdits)]} /> : null}
    {action.estimated && <p className="chat-proposal-estimate">{copy.estimated}</p>}
    {reviewed && <p className="chat-record-revised">{copy.edited}</p>}
    {typeof p.details === 'string' && p.details.trim() && <p className="chat-proposal-notes">{p.details}</p>}
    {!meal && (p.distance !== undefined || (typeof p.pace === 'string' && p.pace)) && <dl className="chat-proposal-extra">
      {p.distance !== undefined && <div><dt>{copy.distanceShort}</dt><dd>{quantity(language, p.distance as number)} km</dd></div>}
      {typeof p.pace === 'string' && p.pace && <div><dt>{copy.paceShort}</dt><dd>{p.pace} min/km</dd></div>}
    </dl>}
  </>;
}

export function ReceiptSummary({ text, receipts, records }: {
  text: string; receipts: RecordedCoachAction[]; records?: DailyRecordsMap;
}) {
  // The confirmed text is immutable. Only style individual values when the
  // exact records still reproduce it, including all entries of a batch.
  for (const language of ['es', 'en'] as const) {
    const copy = coach[language].receipt;
    const rows = receipts.flatMap(receipt => {
      const entry = receiptEntry(receipt, records);
      if (!entry) return [];
      const name = 'name' in entry ? entry.name : entry.activity;
      const kind = 'type' in entry ? mealTypeLabel(language, entry.type) : `${quantity(language, entry.duration)} min`;
      const energy = `${quantity(language, entry.calories)} kcal`;
      const time = entry.time && recordTime(entry.time, language);
      const meta = [kind, energy, time].join(' · ');
      return [{ key: receipt.entryId, name, kind, energy, time, line: `${name} · ${meta}` }];
    });
    if (!rows.length || rows.length !== receipts.length) continue;
    const body = `${rows.map(row => row.line).join('; ')}.`;
    const prefix = [copy.savedToday, interpolate(copy.savedDate, { date: recordDate(receipts[0].dateStr, language) })]
      .find(value => text === value + body);
    if (!prefix) continue;
    return <div className="chat-record-snapshot">
      <span className="sr-only">{prefix}</span>
      {rows.map((row, index) => <p key={row.key} className="chat-record-summary-row">
        <strong>{row.name}</strong><span className="sr-only"> · </span>
        <span className="chat-record-summary-meta">{row.kind} · <b>{row.energy}</b> · {row.time}</span>
        <span className="sr-only">{index + 1 === rows.length ? '.' : '; '}</span>
      </p>)}
    </div>;
  }
  return <p className="chat-record-snapshot">{text}</p>;
}

export function ReceiptRecord({ receipt, records, position, count, language = 'es' }: {
  receipt: RecordedCoachAction; records?: DailyRecordsMap; position: number; count: number; language?: Language;
}) {
  const { receipt: copy, proposal } = coach[language];
  const [open, setOpen] = useState(false);
  const id = useId();
  const entry = receiptEntry(receipt, records);
  if (!entry) return <p className="chat-record-unavailable">{count > 1 ? interpolate(copy.missingNumber, { position }) : copy.missing}</p>;
  const workout = 'activity' in entry ? entry : undefined;
  const name = 'name' in entry ? entry.name : workoutActivityLabel(language, entry.activity);
  return <div className="chat-record-link">
    <button type="button" aria-expanded={open} aria-controls={id}
      aria-label={count > 1 ? interpolate(copy.openGroup, { position, count, name }) : undefined} onClick={() => setOpen(value => !value)}>
      <span>{count > 1 ? interpolate(copy.openNumber, { position }) : copy.open}</span><CaretDown size={16} aria-hidden="true" />
    </button>
    <section hidden={!open} id={id} className="chat-record-detail" aria-label={interpolate(copy.detail, { name })}>
      {open && <>
        <p className="chat-proposal-kind">{'type' in entry ? mealTypeLabel(language, entry.type) : proposal.workout}</p>
        <h4>{name}</h4>
        <dl>
          <div><dt>{proposal.day}</dt><dd><time dateTime={receipt.dateStr}>{recordDate(receipt.dateStr, language)}</time></dd></div>
          {entry.time && <div><dt>{proposal.time}</dt><dd>{recordTime(entry.time, language)}</dd></div>}
          {workout && <div><dt>{proposal.durationShort}</dt><dd>{quantity(language, workout.duration)} min</dd></div>}
          <div><dt>{proposal.energy}</dt><dd>{quantity(language, entry.calories)} kcal</dd></div>
          {workout?.distance !== undefined && <div><dt>{proposal.distanceShort}</dt><dd>{quantity(language, workout.distance)} km</dd></div>}
          {workout?.pace && <div><dt>{proposal.paceShort}</dt><dd>{workout.pace} min/km</dd></div>}
          {!!workout?.muscles?.length && <div><dt>{proposal.muscles}</dt><dd>{workout.muscles.join(', ')}</dd></div>}
        </dl>
        {'type' in entry ? <MealMacroReadout language={language} meals={[entry]} /> : null}
        {entry.details && <p className="chat-proposal-notes">{entry.details}</p>}
      </>}
    </section>
  </div>;
}
