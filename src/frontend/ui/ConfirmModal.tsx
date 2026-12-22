import React from 'react';
import { Button, LoadingButton, Modal, ModalBody, ModalFooter, ModalHeader, ModalTitle, ModalTransition, Text } from '@forge/react';

/** Asks before something that cannot be undone. The confirm button is disabled while it runs. */
export function ConfirmModal({
  open,
  title,
  body,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}): React.JSX.Element {
  return (
    <ModalTransition>
      {open ? (
        <Modal onClose={busy ? () => undefined : onCancel} width="small">
          <ModalHeader>
            <ModalTitle appearance="danger">{title}</ModalTitle>
          </ModalHeader>
          <ModalBody>
            <Text>{body}</Text>
          </ModalBody>
          <ModalFooter>
            <Button appearance="subtle" isDisabled={busy} onClick={onCancel}>
              Cancel
            </Button>
            <LoadingButton appearance="danger" isLoading={busy} onClick={onConfirm}>
              {confirmLabel}
            </LoadingButton>
          </ModalFooter>
        </Modal>
      ) : null}
    </ModalTransition>
  );
}
