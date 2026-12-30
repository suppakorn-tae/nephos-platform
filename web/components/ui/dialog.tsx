"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"


function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

export { Dialog as Root }
export const Portal = DialogPrimitive.Portal
export const Overlay = DialogPrimitive.Overlay
export const Content = DialogPrimitive.Content
export const Title = DialogPrimitive.Title
export const Close = DialogPrimitive.Close

// Keep the browser top layer and ::backdrop for drawers that use showModal.
// The owner controls initial focus, restoration and cancel guards during writes.
export function ModalDialog({ ref, ...props }: React.ComponentProps<"dialog"> & {
  ref: React.RefObject<HTMLDialogElement | null>
}) {
  return (
    <Dialog open modal={false} onOpenChange={open => {
      if (!open) ref.current?.requestClose()
    }}>
      <DialogPrimitive.Content asChild data-slot="dialog-content"
        onEscapeKeyDown={event => {
          // A nested editor handles the first Escape before the drawer can close.
          if (event.target instanceof Element && event.target.closest("[data-escape-scope]")) {
            event.preventDefault()
          }
        }}
        onInteractOutside={event => event.preventDefault()}
        onOpenAutoFocus={event => event.preventDefault()}
        onCloseAutoFocus={event => event.preventDefault()}>
        <dialog {...props} ref={ref} />
      </DialogPrimitive.Content>
    </Dialog>
  )
}

export function DrawerContent({ onDismiss, ...props }: React.ComponentProps<typeof DialogPrimitive.Content> & {
  onDismiss: () => void
}) {
  return (
    <Dialog open onOpenChange={open => { if (!open) onDismiss() }}>
      <DialogPrimitive.Content data-slot="dialog-content" {...props}
        onInteractOutside={event => event.preventDefault()}
        onOpenAutoFocus={event => event.preventDefault()}
        onCloseAutoFocus={event => event.preventDefault()} />
    </Dialog>
  )
}
