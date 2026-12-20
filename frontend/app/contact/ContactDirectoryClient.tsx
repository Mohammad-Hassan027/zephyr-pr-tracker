"use client";

import { useMemo, useState } from "react";
import { Mail, Phone, Search, X } from "@/lib/icons";
import type { ContactGroupKey, ContactRecord, SocialLinkItem } from "@/lib/site-content";

const GROUP_SECTIONS: Array<{
  key: ContactGroupKey;
  title: string;
  subtitle: string;
}> = [
  {
    key: "technical",
    title: "1. Technical Queries",
    subtitle: "Website, registration portal, QR entry passes, and technical support.",
  },
  {
    key: "registration",
    title: "2. General Registration Help",
    subtitle: "Ticket status, waitlist promotions, Razorpay verification, and esports desks.",
  },
  {
    key: "outreach",
    title: "3. Outreach Helpline",
    subtitle: "Inter-collegiate delegations, contingent coordination, and PR attribution.",
  },
  {
    key: "professional_body",
    title: "4. Professional Body Contacts",
    subtitle: "Student chapter heads across ACM, CSI, SIGAI, S4DS, TRS, OWASP, IETE, IEEE, IEI, ASCE, ASME, and AAAI.",
  },
  {
    key: "committee",
    title: "5. Committee-Specific Contacts",
    subtitle: "BBA, RC, Maverics Collective, and Eclipse Racing Club event leads.",
  },
  {
    key: "venue_support",
    title: "6. Venue & On-Campus Support",
    subtitle: "TCET gate entry, auditorium wayfinding, and check-in desks.",
  },
  {
    key: "general",
    title: "7. General Email & Council Desk",
    subtitle: "Official TSDW festival communication channels.",
  },
];

function sanitizeTel(phone: string) {
  return phone.replace(/[^+\d]/g, "");
}

export function ContactDirectoryClient({
  contacts,
  socialLinks,
}: {
  contacts: ContactRecord[];
  socialLinks: SocialLinkItem[];
}) {
  const [query, setQuery] = useState("");
  const [activeGroup, setActiveGroup] = useState<ContactGroupKey | "all">("all");

  const visibleContacts = useMemo(
    () => contacts.filter((c) => c.visible !== false),
    [contacts],
  );

  const filteredContacts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return visibleContacts.filter((c) => {
      if (activeGroup !== "all" && c.group !== activeGroup) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.role.toLowerCase().includes(q) ||
        c.teamOrCommittee.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
      );
    });
  }, [visibleContacts, activeGroup, query]);

  return (
    <div className="space-y-8">
      {/* Search & Group Filter Toolbar */}
      <section className="brutal-card bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search coordinator, chapter (CSI, OWASP, IEEE...), role, or email..."
              aria-label="Search contacts"
              className="field-input pl-9 pr-9 text-xs sm:text-sm"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-ink"
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter contact groups">
            <button
              type="button"
              onClick={() => setActiveGroup("all")}
              aria-pressed={activeGroup === "all"}
              className={`rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition ${
                activeGroup === "all"
                  ? "border-ink bg-ink text-white"
                  : "border-ink/20 bg-canvas text-ink hover:border-ink"
              }`}
            >
              All ({visibleContacts.length})
            </button>
            {GROUP_SECTIONS.map((sec) => (
              <button
                key={sec.key}
                type="button"
                onClick={() => setActiveGroup(sec.key)}
                aria-pressed={activeGroup === sec.key}
                className={`rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition ${
                  activeGroup === sec.key
                    ? "border-ink bg-ink text-white"
                    : "border-ink/20 bg-canvas text-ink hover:border-ink"
                }`}
              >
                {sec.title.replace(/^\d+\.\s*/, "")}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Contact Sections */}
      {filteredContacts.length === 0 ? (
        <div className="brutal-card bg-card p-8 text-center">
          <p className="text-base font-bold text-ink">No matching contacts found</p>
          <p className="mt-1 text-xs text-zinc-600">
            Try clearing your search or selecting All contact groups.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setActiveGroup("all");
            }}
            className="btn-secondary mt-4 text-xs"
          >
            Reset Contact Filters
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {GROUP_SECTIONS.map((section) => {
            const items = filteredContacts.filter((c) => c.group === section.key);
            if (items.length === 0) return null;

            return (
              <section key={section.key} className="space-y-4">
                <div className="border-b-2 border-ink/15 pb-2">
                  <h2 className="font-display text-xl font-extrabold uppercase tracking-tight text-ink sm:text-2xl">
                    {section.title}
                  </h2>
                  <p className="mt-1 text-xs text-zinc-600">{section.subtitle}</p>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {items.map((contact) => {
                    const hasPhone = Boolean(contact.phone && contact.phone.trim());
                    const hasEmail = Boolean(contact.email && contact.email.trim());

                    return (
                      <article
                        key={contact.id}
                        className="brutal-card flex flex-col justify-between bg-card p-5"
                      >
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="pill-chip">{contact.teamOrCommittee}</span>
                            {contact.confirmationStatus === "pending_2027" && (
                              <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
                                Verify 2027
                              </span>
                            )}
                          </div>

                          <div>
                            <h3 className="font-display text-lg font-bold text-ink">
                              {contact.name}
                            </h3>
                            <p className="text-xs font-medium text-zinc-600">
                              {contact.role}
                            </p>
                          </div>

                          {contact.availability && (
                            <p className="rounded-lg border border-ink/10 bg-canvas px-3 py-2 font-mono text-[11px] text-zinc-600">
                              {contact.availability}
                            </p>
                          )}
                        </div>

                        <div className="mt-4 flex flex-wrap gap-2 border-t border-ink/10 pt-3">
                          {hasPhone ? (
                            <a
                              href={`tel:${sanitizeTel(contact.phone)}`}
                              className="btn-primary flex-1 px-3 py-2 text-xs"
                            >
                              <Phone size={13} aria-hidden="true" />
                              <span>{contact.phone}</span>
                            </a>
                          ) : (
                            <span className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-dashed border-zinc-300 bg-zinc-50 px-3 py-2 font-mono text-[11px] text-zinc-500">
                              <Phone size={12} aria-hidden="true" />
                              <span>Phone pending 2027</span>
                            </span>
                          )}

                          {hasEmail && (
                            <a
                              href={`mailto:${contact.email}`}
                              className="btn-secondary flex-1 px-3 py-2 text-xs"
                            >
                              <Mail size={13} aria-hidden="true" />
                              <span className="truncate">{contact.email}</span>
                            </a>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Official Social Channels */}
      {socialLinks.some((s) => s.visible && s.href) && (
        <section className="brutal-card bg-sand/75 p-6">
          <h2 className="font-display text-lg font-extrabold uppercase tracking-tight text-ink">
            Official Digital &amp; Social Channels
          </h2>
          <div className="mt-3 flex flex-wrap gap-3">
            {socialLinks
              .filter((s) => s.visible && s.href)
              .map((s) => (
                <a
                  key={s.id}
                  href={s.href}
                  target={s.href.startsWith("mailto:") ? undefined : "_blank"}
                  rel={s.href.startsWith("mailto:") ? undefined : "noopener noreferrer"}
                  className="btn-secondary px-4 py-2 text-xs"
                >
                  <span>{s.label}:</span>
                  <span className="font-mono font-bold text-accent">{s.handle}</span>
                </a>
              ))}
          </div>
        </section>
      )}
    </div>
  );
}
