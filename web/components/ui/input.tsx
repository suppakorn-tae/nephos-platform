import * as React from "react"
import { cn } from "../../lib/utils.ts"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      className={cn(className)}
      type={type}
      {...props}
    />
  )
}

export { Input }
