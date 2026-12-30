"use client"

import * as React from "react"
import { CheckIcon, ChevronDownIcon, ChevronUpIcon } from "lucide-react"
import { Select as SelectPrimitive } from "radix-ui"
import { cn } from "../../lib/utils.ts"

type ItemProps = Omit<React.ComponentProps<typeof SelectPrimitive.Item>, "value"> & {
  value: string | number
}

// Prefix all values so that the empty filter is a selectable item in Radix.
function SelectItem({ value, children, ...props }: ItemProps) {
  return (
    <SelectPrimitive.Item data-slot="select-item" value={":" + value} data-value={value} {...props}>
      <SelectPrimitive.ItemIndicator><CheckIcon size={14} /></SelectPrimitive.ItemIndicator>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  )
}

function SelectContent({ children, container }: {
  children: React.ReactNode
  container: HTMLDialogElement | null
}) {
  return (
    <SelectPrimitive.Portal container={container}>
      <SelectPrimitive.Content data-slot="select-content" position="popper" sideOffset={4} collisionPadding={8}>
        <SelectPrimitive.ScrollUpButton><ChevronUpIcon size={16} /></SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport>{children}</SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton><ChevronDownIcon size={16} /></SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}

type Props = Omit<React.ComponentProps<typeof SelectPrimitive.Trigger>, "value" | "onChange"> & {
  value: string | number
  required?: boolean
  onValueChange: (value: string) => void
}

function Select({ value, onValueChange, required, disabled, children, className, ref, ...props }: Props) {
  const [container, setContainer] = React.useState<HTMLDialogElement | null>(null)
  const trigger = React.useRef<HTMLButtonElement>(null)
  React.useImperativeHandle(ref, () => trigger.current!, [])
  const selected = React.Children.toArray(children).find((item): item is React.ReactElement<ItemProps> =>
    React.isValidElement<ItemProps>(item) && String(item.props.value) === String(value))
  return (
    <SelectPrimitive.Root value={":" + value} onValueChange={next => onValueChange(next.slice(1))}
      required={required} disabled={disabled} onOpenChange={open => {
        // A modal dialog makes anything outside the top layer inert.
        if (open) setContainer(trigger.current?.closest("dialog") ?? null)
      }}>
      <SelectPrimitive.Trigger data-slot="select-trigger" ref={trigger} className={cn(className || "form-field-control")}
        {...props} data-selected-disabled={selected?.props.disabled} data-value={value}>
        <SelectPrimitive.Value data-slot="select-value">{selected?.props.children}</SelectPrimitive.Value>
        <SelectPrimitive.Icon asChild><ChevronDownIcon size={16} /></SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectContent container={container}>{children}</SelectContent>
    </SelectPrimitive.Root>
  )
}

export { Select, SelectItem }
