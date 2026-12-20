"use client";

import Link from "next/link";
import { ArrowUpRight, Banknote, Calendar, Inbox, Mail, Users } from "@/lib/icons";

export type AdminTabKey =
  | "approvals"
  | "events"
  | "team"
  | "payments"
  | "notifications";

interface AdminTabBarProps {
  activeTab: AdminTabKey;
  onSelectTab: (tab: AdminTabKey) => void;
  pendingCount: number | null;
  eventCount: number;
  memberCount: number;
  paymentAlertCount: number | null;
  notificationAlertCount: number | null;
}

export function AdminTabBar({
  activeTab,
  onSelectTab,
  pendingCount,
  eventCount,
  memberCount,
  paymentAlertCount,
  notificationAlertCount,
}: AdminTabBarProps) {
  const tabs: Array<{
    key: AdminTabKey;
    label: string;
    icon: typeof Inbox;
    badge?: number | null;
    badgeTone?: "amber" | "rose" | "neutral";
  }> = [
    {
      key: "approvals",
      label: "Approvals",
      icon: Inbox,
      badge: pendingCount,
      badgeTone: pendingCount && pendingCount > 0 ? "amber" : "neutral",
    },
    {
      key: "events",
      label: "Events",
      icon: Calendar,
      badge: eventCount,
      badgeTone: "neutral",
    },
    {
      key: "team",
      label: "PR Team",
      icon: Users,
      badge: memberCount,
      badgeTone: "neutral",
    },
    {
      key: "payments",
      label: "Payments",
      icon: Banknote,
      badge: paymentAlertCount,
      badgeTone: paymentAlertCount && paymentAlertCount > 0 ? "rose" : "neutral",
    },
    {
      key: "notifications",
      label: "Notifications",
      icon: Mail,
      badge: notificationAlertCount,
      badgeTone:
        notificationAlertCount && notificationAlertCount > 0 ? "amber" : "neutral",
    },
  ];

  return (
    <div className="surface-card flex flex-col gap-2 p-2 sm:flex-row sm:items-center sm:justify-between">
      <div
        role="tablist"
        aria-label="Admin workspace sections"
        className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          const Icon = tab.icon;
          const showBadge =
            typeof tab.badge === "number" &&
            ((tab.key !== "payments" && tab.key !== "notifications") || tab.badge > 0);

          const badgeClasses =
            tab.badgeTone === "amber"
              ? isActive
                ? "bg-amber-400/20 text-amber-200 border-amber-400/30"
                : "bg-amber-50 text-amber-700 border-amber-200"
              : tab.badgeTone === "rose"
                ? isActive
                  ? "bg-rose-400/20 text-rose-200 border-rose-400/30"
                  : "bg-rose-50 text-rose-700 border-rose-200"
                : isActive
                  ? "bg-white/15 text-white border-white/20"
                  : "bg-zinc-100 text-zinc-600 border-zinc-200";

          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              id={`admin-tab-${tab.key}`}
              aria-selected={isActive}
              aria-controls={`admin-panel-${tab.key}`}
              onClick={() => onSelectTab(tab.key)}
              className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-brand-500/20 ${
                isActive
                  ? "bg-zinc-900 text-white shadow-subtle"
                  : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
              }`}
            >
              <Icon size={14} className="shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
              {showBadge && (
                <span
                  className={`inline-flex min-w-[1.25rem] items-center justify-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none ${badgeClasses}`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <Link
        href="/admin/audit"
        className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-1.5 text-xs font-medium text-zinc-600 transition hover:border-zinc-300 hover:bg-white hover:text-zinc-900"
      >
        <span>Audit Log</span>
        <ArrowUpRight size={13} className="shrink-0" aria-hidden="true" />
      </Link>
    </div>
  );
}
