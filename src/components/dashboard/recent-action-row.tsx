"use client";

import Link from "next/link";
import { ActionStatusBadge } from "@/components/actions/status-badge";
import {
  formatActionWhen,
  type RecentActionItem,
} from "@/server/dashboard/recent-actions-model";
import { cn } from "@/lib/utils";

type RecentActionRowProps = {
  item: RecentActionItem;
  /** Optional denser layout for the header sheet. */
  dense?: boolean;
  /** Close handler for sheet links. */
  onNavigate?: () => void;
};

/**
 * One action row shared by Home and the top-bar activity sheet.
 * Client leaf: optional onClick to dismiss the sheet after tap.
 */
export function RecentActionRow({
  item,
  dense = false,
  onNavigate,
}: RecentActionRowProps) {
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      className={cn(
        "flex min-h-14 items-center gap-3 rounded-2xl px-2 py-2 transition active:bg-lime/30 lg:hover:bg-lime/15",
        dense && "min-h-12 py-1.5"
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-ink">
          {item.title}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-brand-muted">
          <span>{item.typeLabel}</span>
          <span aria-hidden>·</span>
          <span>{formatActionWhen(item.createdAt)}</span>
        </span>
      </span>
      <ActionStatusBadge status={item.status} />
    </Link>
  );
}
