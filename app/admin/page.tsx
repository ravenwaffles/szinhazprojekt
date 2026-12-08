import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin, destroySession } from '@/lib/auth';
import { cancelBookingTx, cancelledByLabel, parseSnapshot } from '@/lib/booking';
import ConfirmButton from '@/app/components/ConfirmButton';

// Az admin felület nézetei. A kiválasztott nézet az URL-ben van (?view=...),
// így frissítés és vissza gomb után is ugyanott marad az ember.
type View = 'events' | 'shows' | 'bookings';

// Admin felület: események, előadások foglaltsága és foglalások kezelése.
// Szerveroldalon készül, az adatokat közvetlenül az adatbázisból kéri le.
export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; view?: string }>;
}) {
  // Védelem: érvényes munkamenet nélkül átirányít a belépési oldalra
  await requireAdmin();

  const { status, view: viewParam } = await searchParams;

  // Az aktív nézet: események (alapértelmezett), foglaltság vagy foglalások
  const view: View =
    viewParam === 'shows' || viewParam === 'bookings' ? viewParam : 'events';

  // A foglalások szűrője: aktív (alapértelmezett), lemondott vagy mind
  const filter = status === 'cancelled' || status === 'all' ? status : 'active';
  const where =
    filter === 'active'
      ? { status: 'CONFIRMED' }
      : filter === 'cancelled'
      ? { status: 'CANCELLED' }
      : {};

  // A számlálók mindig kellenek a fülek feliratához, ezért ezeket mindig lekérjük
  const [eventCount, showCount, activeCount, cancelledCount] = await Promise.all([
    prisma.event.count(),
    prisma.show.count(),
    prisma.booking.count({ where: { status: 'CONFIRMED' } }),
    prisma.booking.count({ where: { status: 'CANCELLED' } }),
  ]);

  // A részletes adatokat csak az éppen látható nézethez kérjük le
  const events =
    view === 'events'
      ? await prisma.event.findMany({
          orderBy: { createdAt: 'desc' },
          include: { _count: { select: { shows: true } } },
        })
      : [];

  // Az előadások a jegyeikkel együtt: a foglaltsági sávokhoz meg kell számolni a foglalt székeket
  const shows =
    view === 'shows'
      ? await prisma.show.findMany({
          orderBy: { startTime: 'asc' },
          include: { event: true, tickets: true },
        })
      : [];

  // A foglalások a jegyekkel és az előadással együtt a táblázathoz, legújabb elöl.
  // A lemondott foglalásoknak már nincsenek jegyeik, az adataik a mentett pillanatképben vannak.
  const bookings =
    view === 'bookings'
      ? await prisma.booking.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          include: {
            tickets: {
              orderBy: { seatNumber: 'asc' },
              include: { show: { include: { event: true } } },
            },
          },
        })
      : [];

  // SERVER ACTION: foglalás lemondása, a székek felszabadítása.
  // A foglalás nem törlődik, "lemondott" státuszt kap a visszakövethetőség miatt.
  async function cancelBooking(formData: FormData) {
    'use server';
    // A Server Action külön, közvetlenül hívható végpont, ezért az oldal védelme
    // önmagában nem elég: minden műveletnél újra ellenőrizzük a belépést.
    await requireAdmin();

    const bookingId = formData.get('bookingId') as string;
    if (!bookingId) return;

    await prisma.$transaction((tx) => cancelBookingTx(tx, bookingId, 'ADMIN'));

    revalidatePath('/admin');
  }

  // SERVER ACTION: esemény törlése.
  // Az aktív foglalások előbb lemondott állapotba kerülnek (ok: az esemény törlése),
  // így az adataik megmaradnak. Az előadások és jegyek a törléskor automatikusan törlődnek (Cascade).
  async function deleteEvent(formData: FormData) {
    'use server';
    await requireAdmin();

    const eventId = formData.get('eventId') as string;
    if (!eventId) return;

    await prisma.$transaction(
      async (tx) => {
        const affected = await tx.booking.findMany({
          where: { status: 'CONFIRMED', tickets: { some: { show: { eventId } } } },
          select: { id: true },
        });
        for (const b of affected) {
          await cancelBookingTx(tx, b.id, 'EVENT_DELETED');
        }
        await tx.event.delete({ where: { id: eventId } });
      },
      { timeout: 30000 }
    );

    revalidatePath('/');
    revalidatePath('/admin');
  }

  // SERVER ACTION: kijelentkezés (a munkamenet-süti törlése)
  async function logout() {
    'use server';
    await destroySession();
    redirect('/admin/login');
  }

  // A fő navigációs sáv fülei
  const sections: { id: View; label: string; count: number; href: string }[] = [
    { id: 'events', label: 'Események', count: eventCount, href: '/admin' },
    { id: 'shows', label: 'Előadások foglaltsága', count: showCount, href: '/admin?view=shows' },
    { id: 'bookings', label: 'Beérkezett foglalások', count: activeCount, href: '/admin?view=bookings' },
  ];

  const sectionTab = (active: boolean) =>
    `relative -mb-px px-5 py-3 text-sm font-semibold border-b-2 transition ${
      active
        ? 'border-indigo-600 text-indigo-700'
        : 'border-transparent text-gray-500 hover:text-gray-800 hover:border-gray-300'
    }`;

  // A foglalások szűrőgombjai (a fő fülektől eltérő, kisebb stílus)
  const tab = (active: boolean) =>
    `px-3 py-1.5 rounded-lg text-sm font-semibold border ${
      active
        ? 'bg-indigo-600 text-white border-indigo-600'
        : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-100'
    }`;

  return (
    <main className="min-h-screen bg-gray-50 p-8 flex flex-col items-center">
      <div className="w-full max-w-5xl">
        <Link href="/" className="text-indigo-600 hover:text-indigo-800 text-sm font-semibold">
          ← Vissza a főoldalra
        </Link>
        <div className="flex items-center justify-between mt-3 mb-6">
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

        {/* NAVIGÁCIÓS SÁV: váltás a nézetek között */}
        <nav className="flex border-b border-gray-300 mb-8 overflow-x-auto" aria-label="Admin nézetek">
          {sections.map((s) => (
            <Link
              key={s.id}
              href={s.href}
              className={sectionTab(view === s.id)}
              aria-current={view === s.id ? 'page' : undefined}
            >
              {s.label}
              <span className="ml-2 rounded-full bg-gray-200 text-gray-600 px-2 py-0.5 text-xs">
                {s.count}
              </span>
            </Link>
          ))}
        </nav>

        {/* ESEMÉNYEK: lista, új esemény felvitele, törlés megerősítéssel */}
        {view === 'events' && (
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xl font-bold text-gray-800">Események ({events.length})</h2>
              <Link
                href="/admin/events/new"
                className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-indigo-700 transition"
              >
                + Új esemény
              </Link>
            </div>
            <div className="bg-white border rounded-xl shadow-sm divide-y">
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
                      message={`„${e.title}” és az összes előadása, jegye törlődik. Az aktív foglalások lemondott állapotba kerülnek, az adataik megmaradnak. Ez nem vonható vissza.`}
                      confirmLabel="Igen, törlöm"
                      className="text-red-600 hover:text-white hover:bg-red-600 border border-red-300 px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                    />
                  </form>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* FOGLALTSÁG: előadásonként a foglalt és az összes hely aránya */}
        {view === 'shows' && (
          <section>
            <h2 className="text-xl font-bold text-gray-800 mb-3">Előadások foglaltsága</h2>
            {shows.length === 0 ? (
              <div className="bg-white border rounded-xl p-8 text-center text-gray-500">
                Még nincs előadás.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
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
            )}
          </section>
        )}

        {/* FOGLALÁSOK: szűrő és táblázat */}
        {view === 'bookings' && (
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <h2 className="text-xl font-bold text-gray-800">Foglalások</h2>
              <div className="flex gap-2">
                {/* A szűrők a view paramétert is megtartják, különben visszaugrana az Események fülre */}
                <Link href="/admin?view=bookings" className={tab(filter === 'active')}>
                  Aktív ({activeCount})
                </Link>
                <Link
                  href="/admin?view=bookings&status=cancelled"
                  className={tab(filter === 'cancelled')}
                >
                  Lemondott ({cancelledCount})
                </Link>
                <Link href="/admin?view=bookings&status=all" className={tab(filter === 'all')}>
                  Mind ({activeCount + cancelledCount})
                </Link>
              </div>
            </div>

            {bookings.length === 0 ? (
              <div className="bg-white border rounded-xl p-8 text-center text-gray-500">
                Nincs ilyen foglalás.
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
                      <th className="px-4 py-3">Foglalás ideje</th>
                      <th className="px-4 py-3">Állapot</th>
                      <th className="px-4 py-3"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {bookings.map((b) => {
                      const cancelled = b.status === 'CANCELLED';
                      // Lemondott foglalásnál a mentett adatokból dolgozunk, aktívnál az élő jegyekből
                      const snap = cancelled ? parseSnapshot(b.snapshot) : null;
                      const show = b.tickets[0]?.show;
                      const title = snap?.eventTitle || show?.event.title || '-';
                      const startTime = snap?.startTime
                        ? new Date(snap.startTime)
                        : show?.startTime ?? null;
                      const seatsText = snap
                        ? snap.seats.map((s) => s.label).join(', ')
                        : b.tickets.map((t) => t.seatNumber).join(', ');
                      const total = snap
                        ? snap.total
                        : b.tickets.reduce((sum, t) => sum + t.price, 0);

                      return (
                        <tr
                          key={b.id}
                          className={`border-t ${cancelled ? 'bg-gray-50 text-gray-500' : ''}`}
                        >
                          <td className="px-4 py-3 font-mono font-bold text-indigo-700">
                            #{b.id.slice(0, 8).toUpperCase()}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-gray-800">{b.customerName}</p>
                            <p className="text-gray-500">{b.email}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p>{title}</p>
                            {startTime && (
                              <p className="text-gray-500">
                                {startTime.toLocaleString('hu-HU', {
                                  dateStyle: 'short',
                                  timeStyle: 'short',
                                })}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">{seatsText || '-'}</td>
                          <td className="px-4 py-3">{total} Ft</td>
                          <td className="px-4 py-3 text-gray-500">
                            {new Date(b.createdAt).toLocaleString('hu-HU', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })}
                          </td>
                          <td className="px-4 py-3">
                            {cancelled ? (
                              <>
                                <span className="inline-block rounded-full bg-red-100 text-red-700 px-2 py-0.5 text-xs font-semibold">
                                  Lemondott
                                </span>
                                <p className="text-xs text-gray-500 mt-1">
                                  {b.cancelledAt &&
                                    new Date(b.cancelledAt).toLocaleString('hu-HU', {
                                      dateStyle: 'short',
                                      timeStyle: 'short',
                                    })}
                                  <br />
                                  {cancelledByLabel(b.cancelledBy)}
                                </p>
                              </>
                            ) : (
                              <span className="inline-block rounded-full bg-green-100 text-green-700 px-2 py-0.5 text-xs font-semibold">
                                Aktív
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {/* Lemondott foglalást nem lehet újra lemondani */}
                            {!cancelled && (
                              <form action={cancelBooking}>
                                <input type="hidden" name="bookingId" value={b.id} />
                                <ConfirmButton
                                  label="Lemondás"
                                  title="Biztosan lemondod a foglalást?"
                                  message={`A(z) #${b.id.slice(0, 8).toUpperCase()} foglalás (${b.customerName}) lemondott állapotba kerül, a székek pedig újra szabadok lesznek.`}
                                  confirmLabel="Igen, lemondom"
                                  className="text-red-600 hover:text-white hover:bg-red-600 border border-red-300 px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                                />
                              </form>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}