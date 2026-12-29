"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, Search, X } from "@/lib/icons";
import { formatFestivalCount, type FestivalTotals } from "@/lib/site-content";
import { BrandMark } from "./BrandMark";

interface HeaderProps {
  showNav?: boolean;
  editionYear?: number;
  logoAssetUrl?: string;
  logoAlt?: string;
  festivalTotals?: FestivalTotals;
}

export default function Header({
  showNav = false,
  editionYear = 2027,
  logoAssetUrl = "",
  logoAlt = "Zephyr Logo",
  festivalTotals,
}: HeaderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [loggingOut, setLoggingOut] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const logoHref = showNav ? "/dashboard" : "/";

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/logout", { method: "POST" });
      router.push("/login?logout=1");
      router.refresh();
    } catch (_err) {
      router.push("/login");
    } finally {
      setLoggingOut(false);
    }
  }

  // Keyboard shortcut listener for ⌘K / Ctrl+K
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
        setMobileMenuOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Close mobile menu on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const navLinks = showNav
    ? [
        { href: "/", label: "Home" },
        { href: "/events", label: "Events" },
        { href: "/clubs", label: "Clubs" },
        { href: "/my-registrations", label: "My Registrations" },
        { href: "/dashboard", label: "Participation" },
        { href: "/dashboard/leaderboard", label: "Leaderboard" },
        { href: "/admin", label: "Admin" },
        { href: "/admin/profile", label: "Profile" },
        { href: "/admin/check-in", label: "Check-in" },
        { href: "/admin/audit", label: "Audit" },
      ]
    : [
        { href: "/", label: "Home" },
        { href: "/about", label: "About" },
        { href: "/events", label: "Events" },
        { href: "/clubs", label: "Clubs" },
        { href: "/sponsors", label: "Sponsors" },
        { href: "/contact", label: "Contact" },
        { href: "/my-registrations", label: "My Registrations" },
      ];

  const quickNav = [
    { title: `Zephyr ${editionYear} Home`, href: "/", category: "Public" },
    { title: "About Zephyr & TSDW Council", href: "/about", category: "Public" },
    {
      title: festivalTotals
        ? `Explore Events Directory · ${formatFestivalCount(
            festivalTotals.publishedEventCount,
            "event",
            "Event count unavailable",
          )}`
        : "Explore Events Directory",
      href: "/events",
      category: "Public",
    },
    {
      title: festivalTotals
        ? `Chapters, Clubs & Committees · ${formatFestivalCount(
            festivalTotals.publishedChapterCount,
            "chapter",
            "Chapter count unavailable",
          )}`
        : "Chapters, Clubs & Committees",
      href: "/clubs",
      category: "Public",
    },
    { title: "Helplines & Coordinator Contacts", href: "/contact", category: "Public" },
    { title: "Sponsors & Partners", href: "/sponsors", category: "Public" },
    { title: "Event Registration Selector", href: "/register", category: "Student" },
    { title: "My Registrations & Entry Pass", href: "/my-registrations", category: "Student" },
    { title: "Club Admin Sign In", href: "/login", category: "Organizer" },
    { title: "Organizer Dashboard & CMS", href: "/admin", category: "Organizer" },
    { title: "Edit Public Club Profile", href: "/admin/profile", category: "Organizer" },
    { title: "Register New Club / Chapter", href: "/signup", category: "Organizer" },
    { title: "PR Member Portal Login", href: "/pr", category: "PR Portal" },
    { title: "Platform Super Admin", href: "/platform/clubs", category: "Platform" },
  ];

  const filteredQuickNav = quickNav.filter(
    (item) =>
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.href.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  function isLinkActive(href: string) {
    if (!pathname) return false;
    if (href === "/") return pathname === "/";
    if (href === "/events") {
      return pathname === "/events" || pathname.startsWith("/events/");
    }
    if (href === "/clubs") {
      return pathname === "/clubs" || pathname.startsWith("/clubs/");
    }
    if (href === "/my-registrations") {
      return pathname === "/my-registrations" || pathname === "/my-status";
    }
    return pathname === href;
  }

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b-2 border-ink bg-canvas/95 backdrop-blur-md">
        <div className="editorial-shell flex min-h-16 items-center justify-between gap-2 py-2">
          <div className="flex min-w-0 items-center gap-4 lg:gap-6">
            <Link
              href={logoHref}
              className="group flex shrink-0 items-center focus:outline-none focus:ring-2 focus:ring-accent/40 rounded-lg"
            >
              <BrandMark
                year={editionYear}
                logoAssetUrl={logoAssetUrl}
                logoAlt={logoAlt}
                compact
              />
            </Link>

            <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
              {navLinks.map((link) => {
                const isActive = isLinkActive(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={isActive ? "page" : undefined}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-accent/40 ${
                      isActive
                        ? "border border-ink bg-ink text-white shadow-brutal-sm"
                        : "text-zinc-700 hover:bg-sand hover:text-ink"
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex min-w-0 items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Open Quick Jump command palette"
              className="inline-flex min-h-9 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-ink/25 bg-card px-2.5 py-1 text-xs font-medium text-zinc-700 transition hover:border-ink hover:bg-white focus:outline-none focus:ring-2 focus:ring-accent/40"
            >
              <Search size={13} aria-hidden="true" />
              <span className="hidden sm:inline">Quick Jump</span>
              <span className="kbd-shortcut hidden sm:inline-flex">⌘K</span>
            </button>

            {showNav ? (
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-lg border border-ink/30 bg-card px-2.5 py-1 text-xs font-semibold text-ink transition hover:border-rose-600 hover:bg-rose-50 hover:text-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500/30 disabled:opacity-50"
              >
                {loggingOut ? "Signing out..." : "Sign out"}
              </button>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden min-h-9 shrink-0 items-center justify-center rounded-lg border border-ink/30 bg-card px-2.5 py-1 text-xs font-semibold text-ink transition hover:border-ink hover:bg-sand/70 focus:outline-none focus:ring-2 focus:ring-accent/40 sm:inline-flex"
                >
                  Club Sign In
                </Link>
                <Link
                  href="/events"
                  className="btn-brand min-h-9 px-3 py-1.5 text-xs"
                >
                  Explore Events
                </Link>
              </>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ink bg-card text-ink transition hover:bg-sand focus:outline-none focus:ring-2 focus:ring-accent/40 lg:hidden"
            >
              {mobileMenuOpen ? (
                <X size={16} aria-hidden="true" />
              ) : (
                <Menu size={16} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Menu Drawer */}
        {mobileMenuOpen && (
          <nav
            id="mobile-nav-drawer"
            aria-label="Mobile navigation"
            className="border-t-2 border-ink bg-card px-4 py-3 lg:hidden"
          >
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {navLinks.map((link) => {
                const isActive = isLinkActive(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={isActive ? "page" : undefined}
                    className={`inline-flex min-h-10 items-center justify-center rounded-lg border px-3 py-2 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-accent/40 ${
                      isActive
                        ? "border-ink bg-ink text-white shadow-brutal-sm"
                        : "border-ink/20 bg-canvas text-ink hover:border-ink hover:bg-sand"
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
              {!showNav && (
                <Link
                  href="/login"
                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-ink/25 bg-sand px-3 py-2 text-xs font-semibold text-ink hover:border-ink sm:hidden"
                >
                  Club Sign In
                </Link>
              )}
            </div>
          </nav>
        )}
      </header>

      {/* ⌘K Command Palette Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-zinc-950/55 p-3 py-6 backdrop-blur-sm sm:p-4 sm:pt-20"
          onClick={() => setSearchOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Quick navigation"
        >
          <div
            className="w-full max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border-2 border-ink bg-card shadow-brutal-lg sm:max-w-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center border-b-2 border-ink bg-sand/60 px-3.5 py-2.5">
              <Search size={14} className="mr-2 shrink-0 text-zinc-600" aria-hidden="true" />
              <input
                type="text"
                placeholder="Jump to page, chapter, or portal..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-zinc-500"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="kbd-shortcut shrink-0"
              >
                ESC
              </button>
            </div>

            <div className="max-h-[70dvh] overflow-y-auto p-2 sm:max-h-80">
              <div className="px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Zephyr {editionYear} Destinations
              </div>
              {filteredQuickNav.length === 0 ? (
                <div className="p-4 text-center text-xs text-zinc-500">
                  No matching destinations found.
                </div>
              ) : (
                filteredQuickNav.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setSearchOpen(false)}
                    className="flex min-h-10 items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-xs font-semibold text-zinc-800 transition hover:bg-sand hover:text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                  >
                    <span className="min-w-0 truncate">{item.title}</span>
                    <span className="shrink-0 rounded border border-ink/20 bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-zinc-600">
                      {item.category}
                    </span>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
