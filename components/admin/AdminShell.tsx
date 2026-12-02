'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { HAS_DATABASE, SHOP_LIVE, SITE_URL } from '@/lib/config';
import { canOpen, isRole, type AdminRole } from '@/lib/roles';
import { getAdminDb } from '@/lib/supabase';
import { AdminLogin } from './AdminLogin';
import { ConfirmHost } from './confirm';

const NAV: { group: string; items: { href: string; label: string }[] }[] = [
  // The admin opens here; no heading above it.
  { group: '', items: [{ href: '/', label: 'Overview' }] },
  // The shop screens exist but stay out of the menu until the shop goes live.
  ...(SHOP_LIVE
    ? [{ group: 'Shop', items: [
        { href: '/orders', label: 'Orders' },
        { href: '/invoices', label: 'Invoices' },
        { href: '/clients', label: 'Clients' },
      ] }]
    : []),
  { group: 'Collection', items: [
    { href: '/pieces', label: 'Pieces' },
    { href: '/sections', label: 'Sections and filters' },
  ] },
  { group: 'Website', items: [
    { href: '/home', label: 'Homepage' },
    { href: '/pages', label: 'Pages' },
    { href: '/menu', label: 'Menus' },
    { href: '/texts', label: 'Texts' },
    { href: '/events', label: 'Events' },
    { href: '/press', label: 'Press' },
    { href: '/instagram', label: 'Instagram' },
  ] },
  { group: 'Contact', items: [
    { href: '/requests', label: 'Appointment requests' },
    { href: '/agenda', label: 'Agenda' },
    { href: '/newsletter', label: 'Newsletter' },
  ] },
  { group: 'Setup', items: [
    { href: '/settings', label: 'Settings' },
    { href: '/shipping', label: 'Shipping' },
    { href: '/booking', label: 'Booking calendar' },
    { href: '/admins', label: 'Admins' },
  ] },
];

const RoleContext = createContext<AdminRole | null>(null);

/** The signed-in admin's role: owner, admin or editor. */
export function useAdminRole() {
  return useContext(RoleContext);
}

type State = 'loading' | 'signed-out' | 'not-admin' | 'ready';

/**
 * Sign-in and navigation for /admin.
 *
 * This decides what to show; it does not protect anything. Every read and
 * write of private data is checked by the database (is_admin(), is_manager()),
 * so skipping this screen gains nothing.
 */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [state, setState] = useState<State>('loading');
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<AdminRole | null>(null);

  const resolve = useCallback(async () => {
    const db = getAdminDb();
    const { data } = await db.auth.getSession();
    if (!data.session) return setState('signed-out');
    const { data: r } = await db.rpc('admin_role');
    setRole(isRole(r) ? r : null);
    setState(isRole(r) ? 'ready' : 'not-admin');
  }, []);

  useEffect(() => {
    if (!HAS_DATABASE) return;
    resolve();
    const { data: sub } = getAdminDb().auth.onAuthStateChange(() => {
      // Deferred: calling Supabase inside this callback can deadlock its auth lock.
      setTimeout(resolve, 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [resolve]);

  useEffect(() => setOpen(false), [pathname]);

  if (!HAS_DATABASE) {
    return (
      <Centered>
        <h1 className="font-display text-3xl">Admin</h1>
        <p className="mt-3 text-sm text-[var(--color-stone)]">
          The database is not connected yet. Set the Supabase keys described in docs/SETUP.md and this page becomes the sign-in.
        </p>
      </Centered>
    );
  }
  if (state === 'loading') return <Centered><p className="text-sm text-[var(--color-stone)]">One moment...</p></Centered>;
  if (state === 'signed-out') return <AdminLogin onDone={resolve} />;
  if (state === 'not-admin') {
    return (
      <Centered>
        <h1 className="font-display text-3xl">No access</h1>
        <p className="mt-3 text-sm text-[var(--color-stone)]">This account is not an admin of this site, or it has been blocked.</p>
        <button className="btn btn-light mt-6" onClick={() => getAdminDb().auth.signOut()}>
          Sign out
        </button>
      </Centered>
    );
  }

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));
  const nav = (
    <nav aria-label="Admin" className="space-y-7">
      {NAV.map((g) => ({ ...g, items: g.items.filter((n) => canOpen(role, n.href)) })).filter((g) => g.items.length > 0).map((g) => (
        <div key={g.group || 'top'}>
          {g.group && <p className="mb-2 px-3 text-[0.62rem] uppercase tracking-[0.28em] text-[var(--color-gold)]">{g.group}</p>}
          <ul>
            {g.items.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={isActive(n.href) ? 'page' : undefined}
                  className={`font-display block border-l px-3 py-1.5 text-[1.12rem] transition ${isActive(n.href) ? 'border-[var(--color-gold)] text-[var(--color-ink)]' : 'border-transparent text-[var(--color-stone)] hover:text-[var(--color-ink)]'}`}
                >
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="admin-ui min-h-svh bg-[var(--color-ivory)] lg:grid lg:grid-cols-[15.5rem_1fr]">
      <aside className="hidden border-r border-[var(--color-line)] bg-[var(--color-pearl)] px-4 py-7 lg:sticky lg:top-0 lg:block lg:h-svh lg:overflow-y-auto">
        <Link href="/" className="mb-9 block px-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-brown-gold.svg?v=3" alt="58 Diamonds" className="h-14 w-auto" />
        </Link>
        {nav}
        <div className="mt-10 space-y-2 px-3 text-[0.66rem] uppercase tracking-[0.22em] text-[var(--color-stone)]">
          <a href={SITE_URL} target="_blank" className="block hover:text-[var(--color-ink)]">View site ↗</a>
          <button onClick={() => getAdminDb().auth.signOut()} className="block uppercase hover:text-[var(--color-ink)]">Sign out</button>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--color-line)] bg-[var(--color-pearl)] px-4 py-3 lg:hidden">
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="text-[0.66rem] uppercase tracking-[0.22em]">
          {open ? 'Close' : 'Menu'}
        </button>
        <Link href="/">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-brown-gold.svg?v=3" alt="58 Diamonds" className="h-9 w-auto" />
        </Link>
      </header>
      {open && (
        <div className="fixed inset-x-0 bottom-0 top-[3.85rem] z-30 overflow-y-auto bg-[var(--color-pearl)] px-4 py-6 lg:hidden">
          {nav}
          <div className="mt-8 flex gap-6 px-3 text-[0.66rem] uppercase tracking-[0.22em] text-[var(--color-stone)]">
            <a href={SITE_URL} target="_blank">View site ↗</a>
            <button onClick={() => getAdminDb().auth.signOut()} className="uppercase">Sign out</button>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-5xl px-4 pb-24 pt-6 sm:px-8 sm:pt-10">
        <RoleContext.Provider value={role}>
          {canOpen(role, pathname) ? (
            children
          ) : (
            <p className="text-[var(--color-stone)]">This part of the admin is for owners and admins.</p>
          )}
        </RoleContext.Provider>
      </main>
      <ConfirmHost />
    </div>
  );
}

export function Centered({ children }: { children: React.ReactNode }) {
  return (
    <main className="admin-ui flex min-h-svh items-center justify-center bg-[var(--color-ivory)] px-5">
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
