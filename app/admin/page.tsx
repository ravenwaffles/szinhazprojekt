import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin, destroySession } from '@/lib/auth';
import ConfirmButton from '@/app/components/ConfirmButton';

// Admin felület: események, előadások foglaltsága és foglalások kezelése.
// Szerveroldalon készül, az adatokat közvetlenül az adatbázisból kéri le.
export default async function AdminPage() {
  // Védelem: érvényes munkamenet nélkül átirányít a belépési oldalra
  await requireAdmin();

  // Az előadások a jegyeikkel együtt: a foglaltsági sávokhoz meg kell számolni a foglalt székeket
  const shows = await prisma.show.findMany({
    orderBy: { startTime: 'asc' },
    include: { event: true, tickets: true },
  });

  // A foglalások a jegyekkel és az előadással együtt a táblázathoz, legújabb elöl
  const bookings = await prisma.booking.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      tickets: {
        orderBy: { seatNumber: 'asc' },
        include: { show: { include: { event: true } } },
      },
    },
  });

  // Az események listája az előadások számával együtt
  const events = await prisma.event.findMany({
    orderBy: { createdAt: 'desc' },
    include: { _count: { select: { shows: true } } },
  });

  // SERVER ACTION: foglalás lemondása, a székek felszabadítása
  async function cancelBooking(formData: FormData) {
    'use server';
    // A Server Action külön, közvetlenül hívható végpont, ezért az oldal védelme
    // önmagában nem elég: minden műveletnél újra ellenőrizzük a belépést.
    await requireAdmin();

    const bookingId = formData.get('bookingId') as string;
    if (!bookingId) return;

    // Egy tranzakcióban fut: a székek felszabadítása és a foglalás törlése
    // vagy együtt sikerül, vagy együtt marad el, félig kész állapot nem maradhat vissza.
    await prisma.$transaction([
      prisma.ticket.updateMany({
        where: { bookingId },
        data: { status: 'FREE', bookingId: null },
      }),
      prisma.booking.delete({ where: { id: bookingId } }),
    ]);

    revalidatePath('/admin');
  }

  // SERVER ACTION: esemény törlése a hozzá tartozó foglalásokkal együtt
  async function deleteEvent(formData: FormData) {
    'use server';
    await requireAdmin();

    const eventId = formData.get('eventId') as string;
    if (!eventId) return;

    // Az esemény törlésekor az előadások és jegyek automatikusan törlődnek (Cascade),
    // a foglalások viszont külön táblában vannak, ezért azokat előbb mi töröljük.
    const affected = await prisma.booking.findMany({
      where: { tickets: { some: { show: { eventId } } } },
      select: { id: true },
    });

    await prisma.$transaction([
      prisma.booking.deleteMany({ where: { id: { in: affected.map((b) => b.id) } } }),
      prisma.event.delete({ where: { id: eventId } }), // az előadások és jegyek automatikusan törlődnek (Cascade)
    ]);

    revalidatePath('/');
    revalidatePath('/admin');
  }

  // SERVER ACTION: kijelentkezés (a munkamenet-süti törlése)
  async function logout() {
    'use server';
    await destroySession();
    redirect('/admin/login');
  }

  return (
    <main className="min-h-screen bg-gray-50 p-8 flex flex-col items-center">
      <div className="w-full max-w-5xl">
        <Link href="/" className="text-indigo-600 hover:text-indigo-800 text-sm font-semibold">
          ← Vissza a főoldalra
        </Link>
        <div className="flex items-center justify-between mt-3 mb-8">
          <h1 className="text-3xl font-bold text-indigo-900">Admin felület</h1>
          <form action={logout}>
            <button
              type="submit"
              className="text-sm text-gray-600 hover:text-gray-900 border border-gray-300 px-3 py-1.5 rounded-lg"
            >
              Kijelentkezés
            </button>
          </form>
        </div>

        {/* ESEMÉNYEK: lista, új esemény felvitele, törlés megerősítéssel */}
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xl font-bold text-gray-800">Események ({events.length})</h2>
          <Link
            href="/admin/events/new"
            className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-indigo-700 transition"
          >
            + Új esemény
          </Link>
        </div>
        <div className="bg-white border rounded-xl shadow-sm divide-y mb-10">
          {events.length === 0 && (
            <p className="p-6 text-center text-gray-500">Még nincs esemény.</p>
          )}
          {events.map((e) => (
            <div key={e.id} className="flex items-center justify-between p-4">
              <div>
                <p className="font-semibold text-gray-800">{e.title}</p>
                <p className="text-sm text-gray-500">
                  {e.category} • {e._count.shows} előadás
                </p>
              </div>
              <form action={deleteEvent}>
                <input type="hidden" name="eventId" value={e.id} />
                {/* A gomb a megerősítő ablak után küldi el az űrlapot */}
                <ConfirmButton
                  label="Törlés"
                  title="Biztosan törölni akarod az eseményt?"
                  message={`„${e.title}” és az összes előadása, jegye és foglalása véglegesen törlődik. Ez nem vonható vissza.`}
                  confirmLabel="Igen, törlöm"
                  className="text-red-600 hover:text-white hover:bg-red-600 border border-red-300 px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                />
              </form>
            </div>
          ))}
        </div>

        {/* FOGLALTSÁG: előadásonként a foglalt és az összes hely aránya */}
        <h2 className="text-xl font-bold text-gray-800 mb-3">Előadások foglaltsága</h2>
        <div className="grid gap-4 md:grid-cols-2 mb-10">
          {shows.map((show) => {
            const total = show.tickets.length;
            const booked = show.tickets.filter((t) => t.status === 'BOOKED').length;
            // Nullával osztás ellen: ha nincs szék, a százalék 0
            const percent = total === 0 ? 0 : Math.round((booked / total) * 100);
            return (
              <div key={show.id} className="bg-white border rounded-xl p-5 shadow-sm">
                <p className="font-semibold text-gray-800">{show.event.title}</p>
                <p className="text-sm text-gray-500">
                  {new Date(show.startTime).toLocaleString('hu-HU', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}{' '}
                  • {show.location}
                </p>
                <div className="w-full bg-gray-200 rounded-full h-2.5 mt-3">
                  <div
                    className="bg-indigo-600 h-2.5 rounded-full"
                    style={{ width: `${percent}%` }}
                  />
                </div>
                <p className="text-sm text-gray-600 mt-2">
                  {booked} / {total} hely foglalt ({percent}%)
                </p>
              </div>
            );
          })}
        </div>

        {/* FOGLALÁSOK: táblázat lemondási lehetőséggel */}
        <h2 className="text-xl font-bold text-gray-800 mb-3">
          Foglalások ({bookings.length})
        </h2>

        {bookings.length === 0 ? (
          <div className="bg-white border rounded-xl p-8 text-center text-gray-500">
            Még nincs foglalás.
          </div>
        ) : (
          <div className="bg-white border rounded-xl shadow-sm overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-100 text-gray-600 uppercase text-xs">
                <tr>
                  <th className="px-4 py-3">Azonosító</th>
                  <th className="px-4 py-3">Vásárló</th>
                  <th className="px-4 py-3">Előadás</th>
                  <th className="px-4 py-3">Székek</th>
                  <th className="px-4 py-3">Összeg</th>
                  <th className="px-4 py-3">Időpont</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => {
                  // Egy foglalás egy előadásra szól, elég az első jegy előadását venni
                  const show = b.tickets[0]?.show;
                  const total = b.tickets.reduce((sum, t) => sum + t.price, 0);
                  return (
                    <tr key={b.id} className="border-t">
                      <td className="px-4 py-3 font-mono font-bold text-indigo-700">
                        #{b.id.slice(0, 8).toUpperCase()}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-gray-800">{b.customerName}</p>
                        <p className="text-gray-500">{b.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        {show ? (
                          <>
                            <p>{show.event.title}</p>
                            <p className="text-gray-500">
                              {new Date(show.startTime).toLocaleString('hu-HU', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                            </p>
                          </>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {b.tickets.map((t) => t.seatNumber).join(', ')}
                      </td>
                      <td className="px-4 py-3">{total} Ft</td>
                      <td className="px-4 py-3 text-gray-500">
                        {new Date(b.createdAt).toLocaleString('hu-HU', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="px-4 py-3">
                        <form action={cancelBooking}>
                          <input type="hidden" name="bookingId" value={b.id} />
                          <ConfirmButton
                            label="Lemondás"
                            title="Biztosan lemondod a foglalást?"
                            message={`A(z) #${b.id.slice(0, 8).toUpperCase()} foglalás (${b.customerName}) törlődik, a székek pedig újra szabadok lesznek.`}
                            confirmLabel="Igen, lemondom"
                            className="text-red-600 hover:text-white hover:bg-red-600 border border-red-300 px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                          />
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}