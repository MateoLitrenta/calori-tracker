import ConfirmationDialog from './ConfirmationDialog';
import type { Language } from '../i18n/language.ts';
import { navigation } from '../i18n/navigation.ts';

export default function DiscardDraftDialog({ onKeep, onDiscard, context, language = 'es' }: {
  onKeep: () => void;
  onDiscard: () => void;
  context?: 'home';
  language?: Language;
}) {
  const copy = navigation[language].discardDraft;
  return <ConfirmationDialog kind="discard" context={context} title={copy.title}
    description={copy.description} cancelLabel={copy.cancel} confirmLabel={copy.confirm}
    onCancel={onKeep} onConfirm={onDiscard} />;
}
