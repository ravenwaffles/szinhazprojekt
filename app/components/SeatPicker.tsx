'use client';

import { useState } from 'react';

// Egy szék (jegy) adatai, ahogy az oldal átadja
type Ticket = {
  id: string;
  seatNumber: string;
  price: number;
  status: string;
};

// A székjel szétbontása sorra és számra: "B12" -> { row: "B", num: 12 }.
// Ebből tudjuk soronként csoportosítani és sorba rendezni a székeket.
function parseSeat(seatNumber: string) {
  const m = seatNumber.match(/^([A-Za-z]+)(\d+)$/);
  if (!m) return { row: seatNumber, num: 0 };
  return { row: m[1].toUpperCase(), num: Number(m[2]) };
}

// Interaktív ülésrend: a székek soronként jelennek meg (felülnézet),
// kattintással kijelölhetők, a kijelölés után megjelenik a foglalási űrlap.
// Kliensoldali komponens ('use client'), mert a kijelölést a böngészőben, azonnal kezeli.
export default function SeatPicker({
  tickets,
  bookTicketsAction,
}: {
  tickets: Ticket[];
  bookTicketsAction: (formData: FormData) => Promise<void>;
}) {
  // A látogató által kijelölt székek azonosítói
  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);

  // Szék ki- vagy bekapcsolása kattintásra
  const toggleSeat = (id: string) => {
    setSelectedSeatIds((prev) =>
      prev.includes(id) ? prev.filter((seatId) => seatId !== id) : [...prev, id]
    );
  };

  // A székek csoportosítása sorok szerint (A sor, B sor...), soronként szám szerint rendezve.
  // A Map kulcsa a sor betűjele, értéke a sor székeinek listája.
  const rowMap = new Map<string, (Ticket & { num: number })[]>();
  for (const t of tickets) {
    const { row, num } = parseSeat(t.seatNumber);
    if (!rowMap.has(row)) rowMap.set(row, []);
    rowMap.get(row)!.push({ ...t, num });
  }
  const rows = Array.from(rowMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([row, seats]) => ({ row, seats: seats.sort((a, b) => a.num - b.num) }));

  // A legszélesebb sor határozza meg az oszlopok számát, így minden sor
  // egyforma széles rácsra kerül, és a rövidebb sorok is egymás alatt maradnak.
  const cols = Math.max(1, ...rows.map((r) => r.seats.length));

  // A kijelölt székek és a végösszegük
  const selectedTickets = tickets.filter((t) => selectedSeatIds.includes(t.id));
  const totalPrice = selectedTickets.reduce((sum, t) => sum + t.price, 0);

  return (
    <div>
      {/* NÉZŐTÉR (felülnézet): a székek a rendelkezésre álló szélességhez igazodnak, nincs görgetősáv */}
      <div
        className="mx-auto w-full"
        style={{
          // A betűméretet a konténer szélességéhez viszonyítjuk (lásd lent, fontSize)
          containerType: 'inline-size',
          // Kevés széknél ne legyenek túl nagyok a székek (kb. 44 px/szék a maximum)
          maxWidth: `${cols * 44 + 64}px`,
        }}
      >
        {/* SZÍNPAD */}
        <div className="w-full bg-gray-200 text-gray-600 text-center py-2 rounded-md font-bold tracking-widest text-xs uppercase mb-6">
          SZÍNPAD
        </div>

        <div className="flex flex-col gap-[3px]">
          {rows.map(({ row, seats }) => (
            <div
              key={row}
              className="grid items-center gap-[3px]"
              style={{
                // Bal oldali sorjel + a székek oszlopai + jobb oldali sorjel
                gridTemplateColumns: `1rem repeat(${cols}, minmax(0, 1fr)) 1rem`,
              }}
            >
              <span className="text-[10px] font-bold text-gray-400 text-center">{row}</span>

              {seats.map((ticket) => {
                const isBooked = ticket.status === 'BOOKED';
                const isSelected = selectedSeatIds.includes(ticket.id);

                return (
                  <button
                    key={ticket.id}
                    type="button"
                    // A foglalt székre nem lehet kattintani
                    disabled={isBooked}
                    onClick={() => toggleSeat(ticket.id)}
                    // Akadálymentesség: a képernyőolvasó a székjelet, az árat és az állapotot is felolvassa
                    title={`${ticket.seatNumber} • ${ticket.price} Ft`}
                    aria-label={`${ticket.seatNumber} szék, ${ticket.price} forint${isBooked ? ', foglalt' : ''}`}
                    aria-pressed={isSelected}
                    style={{
                      // Négyzet alakú szék
                      aspectRatio: '1 / 1',
                      // A szám mérete a szék méretéhez igazodik (legfeljebb 13 px),
                      // így 30 széknél is elfér a szám
                      fontSize: `min(13px, calc((100cqw - 2rem) / ${cols} * 0.4))`,
                    }}
                    className={`w-full p-0 rounded-sm border font-semibold transition flex items-center justify-center overflow-hidden leading-none ${
                      isBooked
                        ? 'bg-gray-200 text-gray-400 border-gray-300 cursor-not-allowed'
                        : isSelected
                        ? 'bg-indigo-600 text-white border-indigo-700 ring-2 ring-inset ring-indigo-300 shadow-md cursor-pointer'
                        : 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100 cursor-pointer'
                    }`}
                  >
                    {ticket.num}
                  </button>
                );
              })}

              {/* Üres cellák, ha egy sor rövidebb a legszélesebbnél (a rács rendben marad) */}
              {Array.from({ length: cols - seats.length }).map((_, i) => (
                <span key={`empty-${i}`} />
              ))}

              <span className="text-[10px] font-bold text-gray-400 text-center">{row}</span>
            </div>
          ))}
        </div>
      </div>

      {/* FOGLALÁSI ŰRLAP: csak akkor jelenik meg, ha van kijelölt szék */}
      {selectedSeatIds.length > 0 && (
        <form
          action={bookTicketsAction}
          className="bg-indigo-50 p-6 rounded-xl border border-indigo-100 mt-6 space-y-4"
        >
          <h3 className="font-bold text-lg text-indigo-950">Foglalás véglegesítése</h3>

          <p className="text-sm text-indigo-800">
            Kijelölt székek:{' '}
            <span className="font-bold">
              {selectedTickets.map((t) => t.seatNumber).join(', ')}
            </span>
          </p>
          <p className="text-base text-indigo-800 font-bold">Végösszeg: {totalPrice} Ft</p>

          {/* Rejtett mező: a kijelölt székek azonosítóit így küldjük el a szervernek */}
          <input type="hidden" name="ticketIds" value={JSON.stringify(selectedSeatIds)} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Teljes név</label>
              <input
                type="text"
                name="customerName"
                required
                placeholder="Gipsz Jakab"
                className="w-full p-2.5 border rounded-lg bg-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">E-mail cím</label>
              <input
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