/**
 * TimeInput -- keyboard HH:MM entry, no clock picker.
 * - Two boxes [HH] : [MM] with numeric keyboard on mobile
 * - Auto-advance: after 2 hr digits cursor moves to MM field
 * - value / onChange mirrors type="time" API ("HH:MM")
 *
 * Fix: on focus the box shows empty so the user can type fresh
 * digits immediately; on blur the value is padded / validated.
 */
import React, { useRef, useState, useEffect } from 'react';

export default function TimeInput({ value = '', onChange, className = '', disabled = false }) {
  const parse = (v) => {
    if (!v) return ['', ''];
    const parts = v.split(':');
    return [parts[0] || '', parts[1] || ''];
  };

  const [hh, setHh] = useState(() => parse(value)[0]);
  const [mm, setMm] = useState(() => parse(value)[1]);
  // While the field is being actively edited we show raw (possibly empty) text;
  // when blurred we show the padded "00" form.
  const [hhFocused, setHhFocused] = useState(false);
  const [mmFocused, setMmFocused] = useState(false);
  const mmRef = useRef(null);
  const hhRef = useRef(null);

  useEffect(() => {
    // Only sync from parent when neither field is focused (avoid clobbering in-progress typing).
    if (!hhFocused && !mmFocused) {
      const [h, m] = parse(value);
      setHh(h);
      setMm(m);
    }
  // (No eslint-disable needed — the no-undef lint profile does not run
  // the react-hooks plugin; the dep list is intentionally just [value]
  // so focus-state reads don't re-fire the sync.)
  }, [value]);

  const emit = (h, m) => {
    if (!h && !m) { onChange(''); return; }
    // Allow HH up to 24 (for durations like supply = 24:00 = full 24 hours).
    // BUGFIX (27-Aug-2026, audit-1 #3 / audit-2 #3): previously clamped at 23,
    // which silently rewrote the supply default "24:00" → "23:00" whenever a
    // supply TimeInput was focused & blurred without typing.
    const hh2 = String(Math.min(24, Math.max(0, parseInt(h) || 0))).padStart(2, '0');
    const mm2 = String(Math.min(59, Math.max(0, parseInt(m) || 0))).padStart(2, '0');
    onChange(hh2 + ':' + mm2);
  };

  /* ── Hours ── */
  const handleHrFocus = (e) => {
    setHhFocused(true);
    // Clear the display so the first keystroke replaces rather than appends.
    // We keep the state value intact so blur can re-pad it.
    e.target.select();
  };
  const handleHrChange = (e) => {
    const raw = e.target.value.replace(/\D/g, '').slice(0, 2);
    setHh(raw);
    if (raw.length === 2) { mmRef.current?.focus(); }
    emit(raw, mm);
  };
  const handleHrBlur = (e) => {
    setHhFocused(false);
    const raw = e.target.value.replace(/\D/g, '');
    if (!raw) { setHh(''); return; }
    // Same fix as emit(): allow 24 (full-day supply default).
    const c = String(Math.min(24, parseInt(raw) || 0)).padStart(2, '0');
    setHh(c); emit(c, mm);
  };
  const handleHrKeyDown = (e) => {
    if (e.key === ':' || e.key === 'ArrowRight') {
      e.preventDefault();
      mmRef.current?.focus();
    }
  };

  /* ── Minutes ── */
  const handleMmFocus = (e) => {
    setMmFocused(true);
    e.target.select();
  };
  const handleMmChange = (e) => {
    const raw = e.target.value.replace(/\D/g, '').slice(0, 2);
    setMm(raw); emit(hh, raw);
  };
  const handleMmBlur = (e) => {
    setMmFocused(false);
    const raw = e.target.value.replace(/\D/g, '');
    if (!raw) { setMm(''); return; }
    const c = String(Math.min(59, parseInt(raw) || 0)).padStart(2, '0');
    setMm(c); emit(hh, c);
  };
  const handleMmKeyDown = (e) => {
    if (e.key === 'Backspace' && mm === '') { hhRef.current?.focus(); hhRef.current?.select(); }
  };

  const box = [
    'h-9 w-10 text-center font-mono font-bold border rounded-lg',
    'focus:outline-none focus:ring-2 focus:ring-teal-400',
    'bg-white text-slate-800 border-slate-300',
    disabled ? 'opacity-50 cursor-not-allowed' : '',
    className,
  ].join(' ');

  return (
    <div className="flex items-center gap-0.5">
      <input ref={hhRef} type="text" inputMode="numeric" pattern="[0-9]*" maxLength={2}
        value={hh} onChange={handleHrChange} onBlur={handleHrBlur}
        onFocus={handleHrFocus} onKeyDown={handleHrKeyDown}
        placeholder="HH" disabled={disabled} className={box} aria-label="Hours" />
      <span className="font-bold text-slate-400 px-0.5">:</span>
      <input ref={mmRef} type="text" inputMode="numeric" pattern="[0-9]*" maxLength={2}
        value={mm} onChange={handleMmChange} onBlur={handleMmBlur}
        onFocus={handleMmFocus} onKeyDown={handleMmKeyDown}
        placeholder="MM" disabled={disabled} className={box} aria-label="Minutes" />
    </div>
  );
}