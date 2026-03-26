"use client";

import type * as React from "react";
import { cn } from "@/lib/utils";

interface ToolbarProps {
  children: React.ReactNode;
  className?: string;
}

export function Toolbar({ children, className }: ToolbarProps) {
  return <div className={cn("flex flex-col gap-3", className)}>{children}</div>;
}
