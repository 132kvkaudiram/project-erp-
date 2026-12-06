import React from 'react';

/* ============================================================
   DeveloperProfile — the developer details page.
   ------------------------------------------------------------
   19-Sep-2026 (owner request): previously these details lived in
   the top-left ☰ hamburger drawer; the owner asked for them to
   move to the END of the tab row ("सबसे बाद में डेवलपर की
   डिटेल्स जैसे हैं उसी अवस्था में") — same content, same visual
   language (teal gradient + avatar + feature pills), now a page.
   ============================================================ */
export default function DeveloperProfile() {
  return (
    <div className="max-w-xl mx-auto">
      <div className="rounded-2xl overflow-hidden shadow-premium bg-gradient-to-b from-teal-950 to-teal-900 text-white">
        {/* header */}
        <div className="px-6 pt-8 pb-6 flex flex-col items-center text-center">
          <div className="relative">
            <div className="absolute -inset-1 rounded-full bg-gradient-to-br from-teal-400 to-emerald-400 blur opacity-60" />
            <img
              src="./developer-pic.png"
              alt="Sandeep Kumar"
              className="relative w-28 h-28 rounded-full object-cover ring-4 ring-white/30 shadow-xl"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
                e.currentTarget.parentElement.querySelector('.fallback-avatar').style.display = 'flex';
              }}
            />
            <div
              className="fallback-avatar relative w-28 h-28 rounded-full bg-teal-700 ring-4 ring-white/30 shadow-xl hidden items-center justify-center text-4xl font-bold"
              style={{ display: 'none' }}
            >
              SK
            </div>
          </div>

          <h2 className="mt-4 text-xl font-bold">Sandeep Kumar</h2>
          <p className="text-sm text-teal-200">ERP Code: 17400793</p>

          <div className="mt-4 px-4 py-2 rounded-full bg-white/10 ring-1 ring-white/20 text-xs">
            ⚡ Substation Energy Log · Developer
          </div>

          <p className="mt-5 text-xs text-teal-200 leading-relaxed">
            Offline-first daily &amp; monthly energy log for 132/33 KV substations. Built with
            React, Vite, Tailwind CSS, IndexedDB, and Capacitor.
          </p>
        </div>

        {/* feature bullets */}
        <div className="border-t border-white/10 px-6 py-4 space-y-2 text-xs text-teal-200">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>Works 100% offline (IndexedDB)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-teal-300" />
            <span>Optional Supabase cloud sync</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-300" />
            <span>Capacitor-ready for Android APK</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-rose-300" />
            <span>A4 print layouts with JE / SDO signatures</span>
          </div>
        </div>

        {/* footer */}
        <div className="border-t border-white/10 px-6 py-4 text-center">
          <p className="text-[11px] text-teal-300">
            © {new Date().getFullYear()} · Developed by Sandeep Kumar
          </p>
        </div>
      </div>
    </div>
  );
}
