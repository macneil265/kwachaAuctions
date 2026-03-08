"use client";

import Link from "next/link";
import { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

interface BaseProps {
  label: string;
  icon: ReactNode;
  className?: string;
  tooltipSide?: "top" | "right" | "bottom" | "left";
}

interface IconButtonProps extends BaseProps {
  type?: "button" | "submit" | "reset";
  onClick?: () => void;
  disabled?: boolean;
}

interface IconLinkProps extends BaseProps {
  href: string;
}

const baseClassName =
  "inline-flex h-8 w-8 items-center justify-center rounded-md bg-transparent transition-colors focus-visible:outline-none focus-visible:ring-2";

export function IconButton({ label, icon, className, type = "button", onClick, disabled, tooltipSide = "top" }: IconButtonProps) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type={type}
            onClick={onClick}
            disabled={disabled}
            aria-label={label}
            className={cn(baseClassName, className)}
            style={{ color: "var(--app-text)" }}
          >
            <span aria-hidden>{icon}</span>
          </button>
        </TooltipTrigger>
        <TooltipContent side={tooltipSide}>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export function IconLink({ label, icon, href, className, tooltipSide = "top" }: IconLinkProps) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Link href={href} aria-label={label} className={cn(baseClassName, "hover:opacity-80", className)} style={{ color: "var(--app-text)" }}>
            <span aria-hidden>{icon}</span>
          </Link>
        </TooltipTrigger>
        <TooltipContent side={tooltipSide}>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
