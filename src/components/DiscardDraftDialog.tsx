import ConfirmationDialog from './ConfirmationDialog';

export default function DiscardDraftDialog({ onKeep, onDiscard, context }: {
  onKeep: () => void;
  onDiscard: () => void;
  context?: 'home';
}) {
  return <ConfirmationDialog kind="discard" context={context} title="¿Descartar los cambios?"
    description="Los cambios sin guardar se perderán." cancelLabel="Seguir editando" confirmLabel="Descartar cambios"
    onCancel={onKeep} onConfirm={onDiscard} />;
}
