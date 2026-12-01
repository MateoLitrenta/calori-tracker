import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Barbell, CaretDown, ForkKnife } from '@phosphor-icons/react';
import type { DailyRecordsMap } from '../types';
import type { DataAction } from '../services/aiService';
import type { RecordedCoachAction } from '../lib/coachActionReview';
import { formatCalories } from '../utils/helpers';
import { receiptEntry, recordDate } from '../lib/coachRecordPresentation';

const quantity = (value: number) => value.toLocaleString('es-AR', { maximumFractionDigits: 20 });

export function ProposalPhoto({ photo }: { photo: Blob }) {
  const image = useRef<HTMLImageElement>(null);
  useLayoutEffect(() => {
    const url = URL.createObjectURL(photo);
    if (image.current) image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  return <img ref={image} width={80} height={80} className="chat-proposal-photo" alt="Foto de la consulta" />;
}

export function ProposedEntrySummary({ action, reviewed }: { action: DataAction; reviewed: boolean }) {
  const p = action.payload;
  const meal = action.type === 'add_meal';
  const Icon = meal ? ForkKnife : Barbell;
  return <>
    <p className="chat-proposal-kind"><Icon size={18} aria-hidden="true" />{meal ? String(p.type) : 'Entrenamiento'}
      <span className="chat-record-time"><time dateTime={String(p.time)}>{String(p.time)}</time> hs</span></p>
    <h4 className="chat-proposal-name">{String(meal ? p.name || 'Comida por completar' : p.activity)}</h4>
    <dl className="chat-proposal-metrics">
      {!meal && <div><dt>Duración</dt><dd>{quantity(p.duration as number)} <span>min</span></dd></div>}
      <div><dt>Energía</dt><dd>{formatCalories(p.calories as number)} <span>kcal</span></dd></div>
    </dl>
    {action.estimated && <p className="chat-proposal-estimate">Propuesta con estimaciones</p>}
    {reviewed && <p className="chat-record-revised">Valores editados por vos</p>}
    {typeof p.details === 'string' && p.details.trim() && <p className="chat-proposal-notes">{p.details}</p>}
    {!meal && (p.distance !== undefined || (typeof p.pace === 'string' && p.pace)) && <dl className="chat-proposal-extra">
      {p.distance !== undefined && <div><dt>Distancia</dt><dd>{quantity(p.distance as number)} km</dd></div>}
      {typeof p.pace === 'string' && p.pace && <div><dt>Ritmo</dt><dd>{p.pace} min/km</dd></div>}
    </dl>}
  </>;
}

export function ReceiptSummary({ text, receipts, records }: {
  text: string; receipts: RecordedCoachAction[]; records?: DailyRecordsMap;
}) {
  // The confirmed text is immutable. Only style individual values when the
  // exact records still reproduce it, including all entries of a batch.
  const rows = receipts.flatMap(receipt => {
    const entry = receiptEntry(receipt, records);
    if (!entry) return [];
    const name = 'name' in entry ? entry.name : entry.activity;
    const kind = 'type' in entry ? entry.type : entry.duration + ' min';
    const energy = formatCalories(entry.calories) + ' kcal';
    const meta = [kind, energy, entry.time].join(' · ');
    return [{ key: receipt.entryId, name, kind, energy, time: entry.time, line: name + ' · ' + meta }];
  });
  const body = rows.map(row => row.line).join('; ') + '.';
  const prefix = ['Registrado hoy: ', 'Registrado el ' + recordDate(receipts[0].dateStr) + ': ']
    .find(value => text === value + body);
  if (!prefix || rows.length !== receipts.length) return <p className="chat-record-snapshot">{text}</p>;
  return <div className="chat-record-snapshot">
    <span className="sr-only">{prefix}</span>
    {rows.map((row, index) => <p key={row.key} className="chat-record-summary-row">
      <strong>{row.name}</strong><span className="sr-only"> · </span>
      <span className="chat-record-summary-meta">{row.kind} · <b>{row.energy}</b> · {row.time}</span>
      <span className="sr-only">{index + 1 === rows.length ? '.' : '; '}</span>
    </p>)}
  </div>;
}

export function ReceiptRecord({ receipt, records, position, count }: {
  receipt: RecordedCoachAction; records?: DailyRecordsMap; position: number; count: number;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const entry = receiptEntry(receipt, records);
  if (!entry) return <p className="chat-record-unavailable">El registro{count > 1 ? ' ' + position : ''} no está disponible en esta fecha.</p>;
  const workout = 'activity' in entry ? entry : undefined;
  const name = 'name' in entry ? entry.name : entry.activity;
  return <div className="chat-record-link">
    <button type="button" aria-expanded={open} aria-controls={id}
      aria-label={count > 1 ? `Ver registro ${position} de ${count}: ${name}` : undefined} onClick={() => setOpen(value => !value)}>
      <span>Ver registro{count > 1 ? ' ' + position : ''}</span><CaretDown size={16} aria-hidden="true" />
    </button>
    <section hidden={!open} id={id} className="chat-record-detail" aria-label={'Detalle de ' + name}>
      {open && <>
        <p className="chat-proposal-kind">{'type' in entry ? entry.type : 'Entrenamiento'}</p>
        <h4>{name}</h4>
        <dl>
          <div><dt>Fecha</dt><dd><time dateTime={receipt.dateStr}>{recordDate(receipt.dateStr)}</time></dd></div>
          {entry.time && <div><dt>Hora</dt><dd>{entry.time}</dd></div>}
          {workout && <div><dt>Duración</dt><dd>{quantity(workout.duration)} min</dd></div>}
          <div><dt>Energía</dt><dd>{formatCalories(entry.calories)} kcal</dd></div>
          {workout?.distance !== undefined && <div><dt>Distancia</dt><dd>{quantity(workout.distance)} km</dd></div>}
          {workout?.pace && <div><dt>Ritmo</dt><dd>{workout.pace} min/km</dd></div>}
          {!!workout?.muscles?.length && <div><dt>Músculos</dt><dd>{workout.muscles.join(', ')}</dd></div>}
        </dl>
        {entry.details && <p className="chat-proposal-notes">{entry.details}</p>}
      </>}
    </section>
  </div>;
}
