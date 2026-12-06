import React, { useState, useRef, useEffect } from 'react';
import CloudSyncBanner from './CloudSyncBanner.jsx';
import AppErrorPanel, {useAppErrors} from './AppErrorPanel.jsx';

const cloudIndicator = {
  checking: { symbol: '↻', label: 'जाँच', title: 'Supabase कनेक्शन की जाँच', color: 'bg-amber-50 text-amber-950 border-amber-300' },
  syncing: { symbol: '↻', label: 'Sync…', title: 'Supabase sync चल रही है', color: 'bg-amber-50 text-amber-950 border-amber-300' },
  ok: { symbol: '✓', label: 'Cloud', title: 'Supabase जुड़ा है', color: 'bg-emerald-50 text-emerald-950 border-emerald-300' },
  warn: { symbol: '!', label: 'Sync', title: 'Supabase sync में समस्या है', color: 'bg-orange-50 text-orange-950 border-orange-300' },
  offline: { symbol: '×', label: 'Cloud', title: 'Supabase कनेक्शन विफल', color: 'bg-rose-50 text-rose-950 border-rose-300' },
};

/* 20-Sep-2026 (owner request): ☰ hamburger menu is BACK — but as a
   DROPDOWN (not the old left slide-in drawer). Tapping ☰ lists ALL
   sections below the header, top→bottom in the owner's order:
   Daily Energy → Supply Position → Upload to ERP (3rd) → Max/Min &
   Tripping → Monthly Energy → Settings → Developer details LAST.
   Tapping an item navigates AND hides the whole menu until ☰ is
   touched again; tapping outside, ✕, or Escape also closes it.
   The horizontal tab row is gone — each page gets the full width. */
export default function Header({ tabs, active, onChange, station, cloud, onCloudSync, onCloudConflicts }) {
  const [openMenu, setOpenMenu] = useState(false);
  const [cloudDetails, setCloudDetails] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const {errors, unseen} = useAppErrors();
  const menuRef = useRef(null);
  const menuBtnRef = useRef(null);
  const indicator = cloudIndicator[cloud.failures.length ? 'warn' : cloud.level];
  const busy = cloud.level === 'syncing' || (cloud.level === 'checking' && !cloud.nextRetryAt);

  /* ★ hamburger dropdown: tap-outside / Escape closes it. The ☰ button
     itself is excluded (menuBtnRef) so its own onClick toggle doesn't
     fight the outside-listener (touchstart fires before click). */
  useEffect(() => {
    if (!openMenu) return;
    const close = (e) => {
      if (menuRef.current && menuRef.current.contains(e.target)) return;
      if (menuBtnRef.current && menuBtnRef.current.contains(e.target)) return;
      setOpenMenu(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setOpenMenu(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  const pick = (id) => {
    onChange(id);
    setOpenMenu(false); // menu hides until ☰ is touched again
  };

  return (
    <>
      <header style={{backgroundImage:'var(--app-header-gradient)'}} className="no-print sticky top-0 z-30 bg-gradient-to-r from-teal-500 via-teal-500 to-teal-500 text-white shadow-premium">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
            <Logo />
              <div className="min-w-0">
                <h1 className="text-[19px] sm:text-xl font-bold leading-tight truncate">
                  {station?.name || '132/33 KV विद्युत उपकेन्द्र'}
                </h1>
                <p className="text-[11px] sm:text-xs text-white/95 mt-0.5 truncate">
                  {station?.place ? `${station.place}` : ''}
                  {station?.division ? `  ·  ${station.division}` : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {!!errors.length && <button type="button" aria-label="ऐप की त्रुटियाँ देखें" aria-expanded={showErrors} onClick={() => setShowErrors(value => !value)} className="min-h-10 min-w-10 rounded-full bg-amber-50 text-amber-950 border border-amber-300">⚠{unseen > 0 ? unseen : ''}</button>}
              <button
                type="button"
                onClick={() => setCloudDetails(value => !value)}
                aria-expanded={cloudDetails}
                aria-label={`${indicator.title} · विवरण खोलें`}
                aria-busy={busy}
                title={indicator.title}
                className={`pill min-h-9 shrink-0 border transition ${indicator.color}`}
              >
                <span aria-hidden="true" className={busy ? 'animate-spin' : ''}>{indicator.symbol}</span>
                <span>{indicator.label}</span>
              </button>

              {/* ★ ☰ hamburger menu button (owner request 20-Sep-2026) —
                  opens the section dropdown below the header */}
              <button
                ref={menuBtnRef}
                onClick={() => setOpenMenu(o => !o)}
                aria-label={openMenu ? 'मेनू बंद करें' : 'मेनू खोलें'}
                aria-expanded={openMenu}
                title="सभी sections देखने व बदलने के लिए टैप करें"
                className={`flex items-center justify-center w-11 h-11 rounded-xl border font-bold transition ${
                  openMenu
                    ? 'bg-white text-teal-900 border-white shadow-glow'
                    : 'bg-teal-800/60 text-white border-teal-300/40 hover:bg-teal-700/70 active:scale-95'
                }`}
              >
                <span className="text-xl leading-none select-none">{openMenu ? '✕' : '☰'}</span>
              </button>
            </div>
          </div>

          {/* ★ ☰ hamburger DROPDOWN — all sections, top→bottom, owner's
              order; hides completely on item tap until ☰ touched again */}
          {openMenu && (
            <nav
              ref={menuRef}
              className="mt-3 menu-pop rounded-2xl bg-teal-950/95 backdrop-blur ring-1 ring-white/10 shadow-premium overflow-hidden"
              aria-label="App sections"
            >
              {tabs.map((t) => {
                const Icon = t.icon;
                const isActive = active === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => pick(t.id)}
                    className={`w-full flex items-center gap-3 px-4 py-3 text-left border-b border-white/5 last:border-b-0 transition ${
                      isActive
                        ? 'bg-white text-teal-900'
                        : 'text-teal-100 hover:bg-teal-800/60 active:bg-teal-800'
                    }`}
                  >
                    <span
                      className={`flex items-center justify-center w-8 h-8 rounded-lg shrink-0 ${
                        isActive ? 'bg-teal-800 text-white' : 'bg-teal-800/50 text-teal-200'
                      }`}
                    >
                      <Icon />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold leading-tight truncate">{t.label}</span>
                      <span className={`block text-[11px] leading-tight truncate ${isActive ? 'text-teal-700' : 'text-teal-300/80'}`}>
                        {t.labelHi}
                      </span>
                    </span>
                    {isActive && <span className="shrink-0 text-teal-800 font-bold">✓</span>}
                  </button>
                );
              })}
            </nav>
          )}
        </div>
        {!!cloud.failures.length && (
          <CloudSyncBanner cloud={cloud} busy={busy} onRetry={onCloudSync} onConflicts={onCloudConflicts} expanded={cloudDetails} onToggle={() => setCloudDetails(value => !value)} />
        )}
        {showErrors && <AppErrorPanel onClose={() => setShowErrors(false)} />}
        {cloudDetails && !cloud.failures.length && <div className="px-3 py-2 text-sm bg-white text-slate-800 border-t">
          <p role="status">{indicator.title}।</p>
          <button type="button" className="min-h-11 underline disabled:opacity-50" disabled={busy} onClick={onCloudSync}>अभी Sync करें</button>
        </div>}
      </header>
    </>
  );
}

const Logo = () => (
  <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center ring-1 ring-teal-200 overflow-hidden shrink-0">
    <img src="./icon.png" alt="App icon" className="w-7 h-7 object-contain" onError={(e) => {
      e.currentTarget.outerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L3 14h7l-1 8 10-12h-7l1-8z" /></svg>';
    }} />
  </div>
);
