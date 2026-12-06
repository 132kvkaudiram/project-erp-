import React from 'react';

export default function Footer() {
  return (
    <footer className="no-print mt-8 bg-teal-950 text-teal-100 py-3 px-4">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
        <div className="flex items-center gap-3">
          <img
            src="./developer-pic.png"
            alt="Sandeep Kumar"
            className="w-9 h-9 rounded-full object-cover ring-1 ring-teal-400/40"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
          <div className="text-left">
            <p className="text-xs sm:text-sm">
              Developed by <span className="font-bold text-white">Sandeep Kumar</span> · ERP Code:{' '}
              <span className="font-bold text-teal-300">17400793</span>
            </p>
            <p className="text-[10px] text-teal-300/80">
              Offline-first · IndexedDB · Capacitor-ready
            </p>
          </div>
        </div>
        <p className="text-[11px] text-teal-300">
          © {new Date().getFullYear()} · Substation Energy Log
        </p>
      </div>
    </footer>
  );
}
