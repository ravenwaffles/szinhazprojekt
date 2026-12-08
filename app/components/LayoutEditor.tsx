'use client';

import { useMemo, useRef, useState } from 'react';
import VenueMap, { type MapSeat } from '@/app/components/VenueMap';
import { VENUES, getVenue, tierPalette, venueSeats, type Venue } from '@/lib/venues';

type LayoutInitial = {
  venue: string;
  categories: { name: string; price: number }[];
  assignments: Record<string, number>;
};

type Category = { id: number; name: string; price: string };

const zoneSize = (rows: number[]) => rows.reduce((sum, n) => sum + n, 0);
const venueSize = (v: Venue) => v.zones.reduce((sum, z) => sum + zoneSize(z.rows), 0);

// Az új esemény ülésrend-szerkesztője: sablon választása, jegykategóriák felvétele,
// a szekciók "átfestése" a kategóriákkal. Az eredményt egy rejtett mezőben (JSON) küldi az űrlap.
export default function LayoutEditor({ initial }: { initial?: LayoutInitial }) {
  const [venueKey, setVenueKey] = useState('nagyeloado');
  const nextId = useRef(3);
  const [categories, setCategories] = useState<Category[]>([
    { id: 1, name: 'Normál', price: '4500' },
    { id: 2, name: 'VIP', price: '9000' },
  ]);
  const [activeId, setActiveId] = useState(1); // az éppen "festett" kategória
  const [assignments, setAssignments] = useState<Record<string, number>>({}); // szekció -> kategória azonosító
  const [hoverZone, setHoverZone] = useState<string | null>(null);

  const venue = getVenue(venueKey) ?? VENUES[0];

  // Egy szekció kategóriája: ha még nincs hozzárendelve (vagy a kategóriát törölték), az első kategória
  const catOf = (zoneId: string) =>
    categories.find((c) => c.id === assignments[zoneId]) ?? categories[0];

  // Színek: a legdrágább kategória a legsötétebb
  const ranked = [...categories].sort(
    (a, b) => (Number(b.price) || 0) - (Number(a.price) || 0) || a.name.localeCompare(b.name)
  );
  const palette = tierPalette(ranked.length);
  const colorOf = (id: number) => palette[Math.max(0, ranked.findIndex((c) => c.id === id))];

  const geo = useMemo(() => venueSeats(venue), [venue]);

  const mapSeats: MapSeat[] = geo.map((g) => {
    const cat = catOf(g.zoneId);
    const col = colorOf(cat.id);
    const hovered = hoverZone === g.zoneId;
    return {
      id: `${g.zoneId}|${g.row}|${g.seat}`,
      x: g.x,
      y: g.y,
      fill: col.fill,
      stroke: hovered ? '#111827' : col.stroke,
      strokeWidth: hovered ? 2 : 1,
      title: `${g.zoneName}, ${g.row}. sor ${g.seat}. szék • ${cat.name} • ${Number(cat.price) || 0} Ft`,
    };
  });

  // Kattintás a térképen: a szekció megkapja az aktív kategóriát
  const paintZone = (seatId: string) => {
    const zoneId = seatId.split('|')[0];
    setAssignments((prev) => ({ ...prev, [zoneId]: activeId }));
  };

  const updateCategory = (id: number, patch: Partial<Category>) =>
    setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const addCategory = () => {
    const id = nextId.current++;
    setCategories((prev) => [...prev, { id, name: `Kategória ${prev.length + 1}`, price: '0' }]);
    setActiveId(id);
  };

  const removeCategory = (id: number) => {
    if (categories.length <= 1) return;
    const rest = categories.filter((c) => c.id !== id);
    setCategories(rest);
    if (activeId === id) setActiveId(rest[0].id);
  };

  // Az űrlappal elküldött adat: sablon, kategóriák, és hogy melyik szekció melyik kategóriát kapta
  const payload = JSON.stringify({
    venue: venue.key,
    categories: categories.map((c) => ({ name: c.name.trim(), price: Number(c.price) })),
    assignments: Object.fromEntries(
      venue.zones.map((z) => [z.id, categories.indexOf(catOf(z.id))])
    ),
  });

  const input = 'p-2 border rounded-lg bg-white text-sm';

  return (
    <div className="space-y-6">
      {/* 1. Nézőtér-sablon */}
      <fieldset>
        <legend className="font-bold text-gray-800 mb-2">1. Nézőtér-sablon</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {VENUES.map((v) => {
            const selected = v.key === venue.key;
            return (
              <label
                key={v.key}
                className={`cursor-pointer rounded-lg border p-3 text-sm ${
                  selected
                    ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-200'
                    : 'border-gray-200 bg-white hover:bg-gray-50'
                }`}
              >
                <input
                  type="radio"
                  name="venue-choice"
                  className="sr-only"
                  checked={selected}
                  onChange={() => setVenueKey(v.key)}
                />
                <span className="block font-semibold text-gray-800">{v.name}</span>
                <span className="block text-xs text-gray-500 mt-1">{v.description}</span>
                <span className="block text-xs text-gray-400 mt-1">{venueSize(v)} hely</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {/* 2. Jegykategóriák */}
      <div>
        <h3 className="font-bold text-gray-800 mb-1">2. Jegykategóriák</h3>
        <p className="text-xs text-gray-500 mb-2">
          Vegyél fel annyi kategóriát, amennyi kell. A ✓ jelöli az aktív kategóriát: ezzel „festheted”
          a szekciókat a térképen.
        </p>
        <div className="space-y-2">
          {categories.map((c) => {
            const col = colorOf(c.id);
            const active = c.id === activeId;
            const used = venue.zones
              .filter((z) => catOf(z.id).id === c.id)
              .reduce((sum, z) => sum + zoneSize(z.rows), 0);
            return (
              <div
                key={c.id}
                className={`flex flex-wrap items-center gap-2 rounded-lg border p-2 ${
                  active ? 'border-orange-400 bg-orange-50' : 'border-gray-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveId(c.id)}
                  aria-pressed={active}
                  aria-label={`${c.name} kategória kiválasztása festéshez`}
                  className="h-8 w-8 rounded border font-bold"
                  style={{ background: col.fill, borderColor: col.stroke, color: col.text }}
                >
                  {active ? '✓' : ''}
                </button>
                <input
                  value={c.name}
                  onChange={(e) => updateCategory(c.id, { name: e.target.value })}
                  aria-label="Kategória neve"
                  maxLength={30}
                  className={`${input} w-40`}
                />
                <input
                  type="number"
                  min={0}
                  value={c.price}
                  onChange={(e) => updateCategory(c.id, { price: e.target.value })}
                  aria-label="Kategória ára (Ft)"
                  className={`${input} w-28`}
                />
                <span className="text-sm text-gray-500">Ft</span>
                <span className="text-xs text-gray-400 ml-auto">{used} hely</span>
                <button
                  type="button"
                  onClick={() => removeCategory(c.id)}
                  disabled={categories.length <= 1}
                  className="text-xs text-red-600 border border-red-300 rounded-lg px-2 py-1 hover:bg-red-600 hover:text-white disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-red-600"
                >
                  Törlés
                </button>
              </div>
            );
          })}
        </div>
        {categories.length < 10 && (
          <button
            type="button"
            onClick={addCategory}
            className="mt-2 text-sm font-semibold text-indigo-600 hover:underline"
          >
            + Új kategória
          </button>
        )}
      </div>

      {/* 3. Szekciók kijelölése */}
      <div>
        <h3 className="font-bold text-gray-800 mb-1">3. Szekciók beállítása</h3>
        <p className="text-xs text-gray-500 mb-2">
          Kattints a térképen a szekciókra, hogy megkapják az aktív kategóriát, vagy válassz a
          listából.
        </p>
        <VenueMap venueKey={venue.key} seats={mapSeats} onSeatClick={paintZone} />

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {venue.zones.map((z) => {
            const cat = catOf(z.id);
            return (
              <label
                key={z.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 p-2 text-sm"
                onMouseEnter={() => setHoverZone(z.id)}
                onMouseLeave={() => setHoverZone(null)}
              >
                <span>
                  <span className="font-semibold text-gray-800">{z.name}</span>
                  <span className="block text-xs text-gray-400">{zoneSize(z.rows)} hely</span>
                </span>
                <select
                  value={cat.id}
                  onChange={(e) =>
                    setAssignments((prev) => ({ ...prev, [z.id]: Number(e.target.value) }))
                  }
                  onFocus={() => setHoverZone(z.id)}
                  onBlur={() => setHoverZone(null)}
                  className={input}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} – {Number(c.price) || 0} Ft
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      </div>

      <input type="hidden" name="layout" value={payload} />
    </div>
  );
}