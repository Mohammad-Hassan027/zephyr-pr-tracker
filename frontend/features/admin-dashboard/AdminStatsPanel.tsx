"use client";

import Link from "next/link";
import { Building2, Settings, Download, Ticket } from "@/lib/icons";
import type { ClubInfo } from "./admin-dashboard.types";
import type { AdminTabKey } from "./AdminTabBar";

interface AdminStatsPanelProps {
  club: ClubInfo | null;
  eventCount: number;
  memberCount: number;
  pendingCount: number | null;
  paymentAlertCount: number | null;
  notificationAlertCount: number | null;
  activeTab: AdminTabKey;
  onSelectTab: (tab: AdminTabKey) => void;
  onOpenSettings: () => void;
  onOpenExport?: () => void;
}

export function AdminStatsPanel({
  club,
  eventCount,
  memberCount,
  pendingCount,
  paymentAlertCount,
  notificationAlertCount,
  activeTab,
  onSelectTab,
  onOpenSettings,
  onOpenExport,
}: AdminStatsPanelProps) {
  const kpis: Array<{
    tab: AdminTabKey;
    label: string;
    value: string | number;
    tone: "amber" | "rose" | "neutral";
  }> = [
    {
      tab: "approvals",
      label: "Pending Reviews",
      value: pendingCount ?? "—",
      tone: pendingCount && pendingCount > 0 ? "amber" : "neutral",
    },
    {
      tab: "events",
      label: "Active Events",
      value: eventCount,
      tone: "neutral",
    },
    {
      tab: "team",
      label: "PR Members",
      value: memberCount,
      tone: "neutral",
    },
    {
      tab: "payments",
      label: "Payment Alerts",
      value: paymentAlertCount ?? "—",
      tone: paymentAlertCount && paymentAlertCount > 0 ? "rose" : "neutral",
    },
    {
      tab: "notifications",
      label: "Notification Alerts",
      value: notificationAlertCount ?? "—",
      tone:
        notificationAlertCount && notificationAlertCount > 0 ? "amber" : "neutral",
    },
  ];

  return (
    <section className="surface-card space-y-5 p-5 sm:p-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="pill-chip">Admin Workspace</span>
            {club && (
              <span className="min-w-0 break-all font-mono text-xs text-zinc-400">
                /{club.slug}
              </span>
            )}
          </div>
          <h1 className="page-title mt-2">
            {club ? `${club.name} Control Center` : "Manage events and approvals"}
          </h1>
          <p className="page-subtitle">
            Review incoming registrations, publish events, manage PR access codes, reconcile payments, and monitor notification delivery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          <Link
            href="/admin/check-in"
            className="btn-brand px-3.5 py-2 text-xs"
            title="Gate Check-in Scanner"
          >
            <Ticket size={14} className="shrink-0" aria-hidden="true" />
            Gate Check-in
          </Link>
          {onOpenExport && (
            <button
              type="button"
              onClick={onOpenExport}
              className="btn-secondary px-3 py-2 text-xs"
              title="Export Club Data"
            >
              <Download size={13} className="shrink-0" aria-hidden="true" />
              Export
            </button>
          )}
          <Link
            href="/admin/profile"
            className="btn-secondary px-3 py-2 text-xs"
            title="Edit Public Club Profile"
          >
            <Building2 size={13} className="shrink-0" aria-hidden="true" />
            Profile
          </Link>
          <button
            type="button"
            onClick={onOpenSettings}
            className="btn-secondary px-3 py-2 text-xs"
            title="Club Settings"
          >
            <Settings size={13} className="shrink-0" aria-hidden="true" />
            Settings
          </button>
        </div>
      </div>

      {/* Interactive KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5 sm:gap-3">
        {kpis.map((kpi) => {
          const isActive = activeTab === kpi.tab;
          const borderTone = isActive
            ? "border-zinc-900 bg-zinc-50 ring-1 ring-zinc-900/10"
            : kpi.tone === "amber"
              ? "border-amber-200/90 bg-amber-50/40 hover:border-amber-300"
              : kpi.tone === "rose"
                ? "border-rose-200/90 bg-rose-50/40 hover:border-rose-300"
                : "border-zinc-200/90 bg-zinc-50/60 hover:border-zinc-300";

          const valueTone =
            kpi.tone === "amber"
              ? "text-amber-700"
              : kpi.tone === "rose"
                ? "text-rose-700"
                : "text-zinc-900";

          return (
            <button
              key={kpi.tab}
              type="button"
              onClick={() => onSelectTab(kpi.tab)}
              className={`rounded-lg border px-3.5 py-2.5 text-left transition focus:outline-none focus:ring-2 focus:ring-brand-500/20 ${borderTone}`}
            >
              <p className={`font-mono text-lg font-bold leading-tight ${valueTone}`}>
                {kpi.value}
              </p>
              <p className="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                {kpi.label}
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
