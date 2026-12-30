"use client"

import * as React from "react"
import { Popover as PopoverPrimitive, DropdownMenu as MenuPrimitive } from "radix-ui"
import { Button } from "./button.tsx"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuItem } from "./dropdown-menu.tsx"

type Props = Omit<React.ComponentProps<"div">, "role"> & {
  menu?: boolean
  preserveEscape?: boolean
  role?: "group" | "region"
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: React.ReactElement
  onVisibility: (opened: boolean, panel: HTMLDivElement) => void
}

// Radix owns activation and dismissal. The browser top layer keeps dashboard
// panels anchored above scrollable tables and the sticky console bar.
export function DashboardPopover({ menu, preserveEscape, open, onOpenChange, trigger, onVisibility, ref, ...props }: Props) {
  const anchor = React.useRef<HTMLButtonElement>(null)
  const panel = React.useRef<HTMLDivElement>(null)
  const wasOpen = React.useRef(false)
  React.useImperativeHandle(ref, () => panel.current!, [open])
  React.useLayoutEffect(() => {
    const element = panel.current
    if (!element || wasOpen.current === open) return
    wasOpen.current = open
    if (open) element.showPopover({ source: anchor.current! })
    onVisibility(open, element)
    if (!open && document.activeElement === document.body) anchor.current?.focus({ preventScroll: true })
  }, [open, onVisibility])

  const Root = menu ? DropdownMenu : PopoverPrimitive.Root
  const Trigger = menu ? DropdownMenuTrigger : PopoverPrimitive.Trigger
  const Content = menu ? MenuPrimitive.Content : PopoverPrimitive.Content
  const body = (
    <div {...props} role={menu ? "menu" : props.role} ref={panel}
      popover={menu ? "manual" : "auto"} onToggle={event => {
        if (event.newState === "closed" && open) onOpenChange(false)
      }}>
      <MenuVisible.Provider value={!!menu && open}>{props.children}</MenuVisible.Provider>
    </div>
  )
  return <Root open={open} modal={false} onOpenChange={onOpenChange}>
    <Trigger asChild aria-controls={props.id} data-slot={menu ? "dropdown-menu-trigger" : "popover-trigger"}
      ref={anchor} aria-haspopup={menu ? "menu" : undefined}>{trigger}</Trigger>
    {open ? <Content asChild loop={menu || undefined} data-slot={menu ? "dropdown-menu-content" : "popover-content"}
      aria-labelledby={props["aria-labelledby"]}
      onCloseAutoFocus={event => {
        event.preventDefault()
        if (document.activeElement === document.body) anchor.current?.focus({ preventScroll: true })
      }}
      onEscapeKeyDown={event => {
        if (preserveEscape) event.preventDefault()
      }}>{body}</Content> : body}
  </Root>
}

// Keep the closed panel available to aria-controls and server rendering.
const MenuVisible = React.createContext(false)

export function MenuAction(props: React.ComponentProps<typeof Button>) {
  const button = <Button {...props} />
  if (!React.useContext(MenuVisible)) return button
  return <DropdownMenuItem asChild onSelect={event => {
    // The feature decides whether a pending or unavailable action can close.
    event.preventDefault()
  }}>{button}</DropdownMenuItem>
}
