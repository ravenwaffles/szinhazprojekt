'use client';

import { useState } from 'react';
import VenueMap, { type MapSeat } from '@/app/components/VenueMap';
import { getVenue, tierPalette } from '@/lib/venues';

// Egy szék (jegy) adatai, ahogy az oldal átadja
type Ticket = {
  id: string;
  seatNumber: string;
  price: number;
  status: string;
  section: string; // szekció neve (régi székeknél üres)
  tier: string; // jegykategória (régi székeknél üres)
  col: number; // oszlop-pozíció a rácson (csak a rácsos nézethez)
  x: number; // hely a térképen (csak a sablonos nézethez)
  y: number;
};

// A székjel szétbontása sorra és számra: "B12" -> { row: "B", num: 12 } (rácsos nézet)
function parseSeat(seatNumber: string) {
  const m = seatNumber.match(/^([A-Za-z]+)(\d+)$/);
  if (!m) return { row: seatNumber, num: 0 };
  return { row: m[1].toUpperCase(), num: Number(m[2]) };
}

// Rácsos nézet: jegykategóriák színei (a Tailwind csak a teljes osztályneveket ismeri fel)
const TIER_STYLES = [
  'bg-sky-50 border-sky-300 text-sky-800 hover:bg-sky-100',
  'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100',
  'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100',
  'bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100',
  'bg-violet-50 border-violet-300 text-violet-800 hover:bg-violet-100',
];
const TIER_SWATCHES = [
  'bg-sky-50 border-sky-300',
  'bg-amber-50 border-amber-300',
  'bg-emerald-50 border-emerald-300',
  'bg-rose-50 border-rose-300',
  'bg-violet-50 border-violet-300',
];
const DEFAULT_FREE = 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100';
const DEFAULT_SWATCH = 'bg-indigo-50 border-indigo-200';

// Interaktív ülésrend. Ha az előadáshoz nézőtér-sablon tartozik, térkép jelenik meg,
// egyébként a soronkénti rácsos nézet. A kijelölés és a foglalási űrlap mindkettőnél ugyanaz.
export default function SeatPicker({
  tickets,
  venue: venueKey = '',
  bookTicketsAction,
}: {
  tickets: Ticket[];
  venue?: string;
  bookTicketsAction: (formData: FormData) => Promise<void>;
}) {
  // A látogató által kijelölt székek azonosítói
  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);

  const toggleSeat = (id: string) => {
    setSelectedSeatIds((prev) =>
      prev.includes(id) ? prev.filter((seatId) => seatId !== id) : [...prev, id]
    );
  };

  const mapMode = !!getVenue(venueKey);
  const selectedSet = new Set(selectedSeatIds);

  // Minden székhez kiszámoljuk a sorát, számát és az oszlopát (a rácsos nézethez)
  const seats = tickets.map((t) => {
    const { row, num } = parseSeat(t.seatNumber);
    return { ...t, row, num, pos: t.col > 0 ? t.col : num, tierName: t.tier || 'Normál' };
  });

  // A jegykategóriák és árszintjeik (a jelmagyarázathoz és a színezéshez)
  const tierMap = new Map<string, { min: number; max: number }>();
  for (const s of seats) {
    const cur = tierMap.get(s.tierName);
    if (!cur) tierMap.set(s.tierName, { min: s.price, max: s.price });
    else {
      cur.min = Math.min(cur.min, s.price);
      cur.max = Math.max(cur.max, s.price);
    }
  }
  const tiers = Array.from(tierMap.entries())
    .sort(([an, a], [bn, b]) => a.min - b.min || an.localeCompare(bn))
    .map(([name, range], index) => ({ name, ...range, index }));
  const multiTier = tiers.length > 1;
  const tierIndex = new Map(tiers.map((t) => [t.name, t.index]));
  const freeClass = (name: string) =>
    multiTier ? TIER_STYLES[(tierIndex.get(name) ?? 0) % TIER_STYLES.length] : DEFAULT_FREE;
  const priceText = (t: { min: number; max: number }) =>
    t.min === t.max ? `${t.min} Ft` : `${t.min}–${t.max} Ft`;

  // Térképes nézet: a legdrágább kategória a legsötétebb
  const byPriceDesc = [...tiers].sort((a, b) => b.max - a.max || a.name.localeCompare(b.name));
  const palette = tierPalette(byPriceDesc.length);
  const mapColor = new Map(byPriceDesc.map((t, i) => [t.name, palette[i]]));

  const mapSeats: MapSeat[] = mapMode
    ? tickets.map((t) => {
        const booked = t.status === 'BOOKED';
        const selected = selectedSet.has(t.id);
        const tierName = t.tier || 'Normál';
        const c = mapColor.get(tierName) ?? palette[0];
        return {
          id: t.id,
          x: t.x,
          y: t.y,
          fill: booked ? '#d1d5db' : selected ? '#f97316' : c.fill,
          stroke: booked ? '#9ca3af' : selected ? '#9a3412' : c.stroke,
          strokeWidth: selected ? 2 : 1,
          title: `${t.seatNumber} • ${tierName} • ${t.price} Ft${booked ? ' (foglalt)' : ''}`,
          disabled: booked,
          selected,
        };
      })
    : [];

  // Rácsos nézet: sorok szerinti csoportosítás
  const rowMap = new Map<string, typeof seats>();
  for (const s of seats) {
    if (!rowMap.has(s.row)) rowMap.set(s.row, []);
    rowMap.get(s.row)!.push(s);
  }
  const rows = Array.from(rowMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([row, rowSeats]) => ({
      row,
      section: rowSeats[0].section,
      seats: rowSeats.sort((a, b) => a.pos - b.pos),
    }));
  const hasSections = new Set(rows.map((r) => r.section).filter(Boolean)).size > 1;
  const cols = Math.max(1, ...seats.map((s) => s.pos));

  // A kijelölt székek és a végösszegük (az árat a szék adatai adják, szekciónként eltérhet)
  const selectedTickets = tickets.filter((t) => selectedSet.has(t.id));
  const totalPrice = selectedTickets.reduce((sum, t) => sum + t.price, 0);

  return (
    <div>
      {mapMode ? (
        <VenueMap venueKey={venueKey} seats={mapSeats} onSeatClick={toggleSeat} />
      ) : (
        // RÁCSOS NÉZET: a székek a rendelkezésre álló szélességhez igazodnak, nincs görgetősáv
        <div
          className="mx-auto w-full"
          style={{ containerType: 'inline-size', maxWidth: `${cols * 44 + 64}px` }}
        >
          <div className="w-full bg-gray-200 text-gray-600 text-center py-2 rounded-md font-bold tracking-widest text-xs uppercase mb-4">
            SZÍNPAD
          </div>

          <div className="flex flex-col gap-[3px]">
            {rows.map(({ row, section, seats: rowSeats }, idx) => (
              <div key={row}>
                {hasSections && (idx === 0 || rows[idx - 1].section !== section) && (
                  <div className="mt-3 mb-1 text-center text-[11px] font-bold uppercase tracking-wider text-gray-500">
                    {section}
                  </div>
                )}

                <div
                  className="grid items-center gap-[3px]"
                  style={{ gridTemplateColumns: `1rem repeat(${cols}, minmax(0, 1fr)) 1rem` }}
                >
                  <span
                    className="text-[10px] font-bold text-gray-400 text-center"
                    style={{ gridColumn: 1, gridRow: 1 }}
                  >
                    {row}
                  </span>

                  {rowSeats.map((ticket) => {
                    const isBooked = ticket.status === 'BOOKED';
                    const isSelected = selectedSet.has(ticket.id);
                    const where = ticket.section ? `${ticket.section}, ` : '';

                    return (
                      <button
                        key={ticket.id}
                        type="button"
                        disabled={isBooked}
                        onClick={() => toggleSeat(ticket.id)}
                        title={`${ticket.seatNumber} • ${ticket.tierName} • ${ticket.price} Ft`}
                        aria-label={`${where}${ticket.seatNumber} szék, ${ticket.tierName}, ${ticket.price} forint${isBooked ? ', foglalt' : ''}`}
                        aria-pressed={isSelected}
                        style={{
                          gridColumn: ticket.pos + 1,
                          gridRow: 1,
                          aspectRatio: '1 / 1',
                          fontSize: `min(13px, calc((100cqw - 2rem) / ${cols} * 0.4))`,
                        }}
                        className={`w-full p-0 rounded-sm border font-semibold transition flex items-center justify-center overflow-hidden leading-none ${
                          isBooked
                            ? 'bg-gray-200 text-gray-400 border-gray-300 cursor-not-allowed'
                            : isSelected
                            ? 'bg-indigo-600 text-white border-indigo-700 ring-2 ring-inset ring-indigo-300 shadow-md cursor-pointer'
                            : `${freeClass(ticket.tierName)} cursor-pointer`
                        }`}
                      >
                        {ticket.num}
                      </button>
                    );
                  })}

                  <span
                    className="text-[10px] font-bold text-gray-400 text-center"
                    style={{ gridColumn: cols + 2, gridRow: 1 }}
                  >
                    {row}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* JELMAGYARÁZAT: jegykategóriák árakkal, kijelölt és foglalt */}
      <div className="flex flex-wrap gap-x-6 gap-y-2 justify-center text-sm text-gray-600 pt-6 mt-6 border-t border-gray-100">
        {mapMode
          ? byPriceDesc.map((t, i) => (
              <div key={t.name} className="flex items-center gap-2">
                <span
                  className="w-4 h-4 rounded-sm border"
                  style={{ background: palette[i].fill, borderColor: palette[i].stroke }}
                ></span>
                <span>
                  {t.name} – {priceText(t)}
                </span>
              </div>
            ))
          : tiers.map((t) => (
              <div key={t.name} className="flex items-center gap-2">
                <span
                  className={`w-4 h-4 border rounded-sm ${
                    multiTier ? TIER_SWATCHES[t.index % TIER_SWATCHES.length] : DEFAULT_SWATCH
                  }`}
                ></span>
                <span>{multiTier ? `${t.name} – ${priceText(t)}` : 'Szabad'}</span>
              </div>
            ))}
        <div className="flex items-center gap-2">
          <span
            className={`w-4 h-4 rounded-sm border ${
              mapMode ? 'bg-orange-500 border-orange-800' : 'bg-indigo-600 border-indigo-700'
            }`}
          ></span>
          <span>Kijelölt</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-4 h-4 bg-gray-200 border border-gray-300 rounded-sm"></span>
          <span>Foglalt</span>
        </div>
      </div>

      {/* FOGLALÁSI ŰRLAP: csak akkor jelenik meg, ha van kijelölt szék */}
      {selectedSeatIds.length > 0 && (
        <form
          action={bookTicketsAction}
          className="bg-indigo-50 p-6 rounded-xl border border-indigo-100 mt-6 space-y-4"
        >
          <h3 className="font-bold text-lg text-indigo-950">Foglalás véglegesítése</h3>

          <div className="text-sm text-indigo-800">
          <p>Kijelölt székek ({selectedTickets.length} db):</p>
          <ul className="mt-2 max-h-64 overflow-y-auto list-disc pl-5 space-y-1 font-bold">
              {selectedTickets.map((t) => (
                <li key={t.id}>
                  {t.seatNumber} ({t.price} Ft)
                </li>
              ))}
            </ul>
          </div>
          <p className="text-base text-indigo-800 font-bold">Végösszeg: {totalPrice} Ft</p>

          {/* Rejtett mező: a kijelölt székek azonosítóit így küldjük el a szervernek */}
          <input type="hidden" name="ticketIds" value={JSON.stringify(selectedSeatIds)} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label htmlFor="customerName" className="block text-xs font-semibold text-gray-700 mb-1">
                Teljes név
              </label>
              <input
                id="customerName"
                type="text"
                name="customerName"
                required
                placeholder="Gipsz Jakab"
                className="w-full p-2.5 border rounded-lg bg-white text-sm"
              />
            </div>
            <div>
              <label htmlFor="email" className="block text-xs font-semibold text-gray-700 mb-1">
                E-mail cím
              </label>
              <input
                id="email"
                type="email"
                name="email"
                required
                placeholder="jakab@example.com"
                className="w-full p-2.5 border rounded-lg bg-white text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full bg-indigo-600 text-white py-3 rounded-lg font-bold hover:bg-indigo-700 transition mt-4"
          >
            Foglalás elküldése
          </button>
        </form>
      )}
    </div>
  );
}