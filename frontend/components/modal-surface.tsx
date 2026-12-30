"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "lucide-react";

import { BackClosesPopUp } from "@/components/back-closes-pop-up";
import { useIsMobile } from "@/hooks/use-mobile";
import { useElementFocusedBeforeOpening, useReturnFocus } from "@/hooks/use-return-focus";
import { useSlideDownToClose } from "@/hooks/use-slide-down-to-close";

interface ModalSurfaceProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
  showCloseOnPhone?: boolean;
  showCloseOnComputer?: boolean;
  closeLabel?: string;
  className?: string;
  showHandleOnPhone?: boolean;
}

export function ModalSurface({
  open,
  onOpenChange,
  title,
  children,
  footer,
  width,
  showCloseOnPhone = false,
  showCloseOnComputer = false,
  closeLabel = "Close",
  className = "",
  showHandleOnPhone = false,
}: ModalSurfaceProps) {
  const isMobile = useIsMobile();
  const openerElement = useElementFocusedBeforeOpening(open);
  const returnFocus = useReturnFocus({ openerElement });
  const slideReference = useSlideDownToClose(isMobile, () => onOpenChange(false));
  const contentClassName = `${isMobile ? "lib-sheet" : "lib-dialog"} ${className}`;
  const isCloseShown = isMobile ? showCloseOnPhone : showCloseOnComputer;
  const contentStyle =
    !isMobile && width !== undefined
      ? { width: `min(${width}px, calc(100vw - 32px))` }
      : undefined;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="lib-scrim" />
        <DialogPrimitive.Content ref={slideReference} className={contentClassName} style={contentStyle} {...returnFocus}>
          <BackClosesPopUp />
          {isMobile && showHandleOnPhone ? (
            <span aria-hidden="true" className="h-[5px] w-11 shrink-0 self-center rounded-full bg-muted-foreground/40" />
          ) : null}
          {isCloseShown ? (
            <div className="lib-sheet-head">
              <DialogPrimitive.Title className="lib-dialog-title">{title}</DialogPrimitive.Title>
              <DialogPrimitive.Close asChild>
                <button type="button" className="lib-icon-btn" aria-label={closeLabel}>
                  <X className="size-4" aria-hidden="true" />
                </button>
              </DialogPrimitive.Close>
            </div>
          ) : (
            <DialogPrimitive.Title className="lib-dialog-title">{title}</DialogPrimitive.Title>
          )}
          {children}
          {footer ? <div className="lib-dialog-actions">{footer}</div> : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
