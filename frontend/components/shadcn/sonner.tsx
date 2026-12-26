"use client"

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"

// Keeps toasts below the auth theme toggle and the realtime reconnect banner.
export const TOAST_TOP_OFFSET_PIXELS = 72
export const TOAST_EDGE_GAP_PIXELS = 16
export const TOAST_STACK_GAP_PIXELS = 8

// The rail width is zero outside the app shell (see globals.css).
export const TOAST_SIDE_OFFSET = `calc(var(--app-rail-width, 0px) + ${TOAST_EDGE_GAP_PIXELS}px)`

const TOAST_OFFSET = {
  top: TOAST_TOP_OFFSET_PIXELS,
  right: TOAST_SIDE_OFFSET,
  bottom: TOAST_EDGE_GAP_PIXELS,
  left: TOAST_SIDE_OFFSET,
}

function toasterTheme(resolvedTheme: string | undefined): ToasterProps["theme"] {
  return resolvedTheme === "light" || resolvedTheme === "dark" ? resolvedTheme : "system"
}

const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme } = useTheme()

  return (
    <Sonner
      theme={toasterTheme(resolvedTheme)}
      position="top-right"
      offset={TOAST_OFFSET}
      mobileOffset={TOAST_OFFSET}
      closeButton
      expand
      gap={TOAST_STACK_GAP_PIXELS}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin motion-reduce:animate-none" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius-lg)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
