import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import ConfirmButton from '@/app/components/ConfirmButton';
import { cancelBookingTx, cancelledByLabel, parseSnapshot } from '@/lib/booking';

// Lemondási feltétel: az előadás kezdete előtt legalább ennyi órával lehet lemondani.
// Ha a szabály változik, elég ezt az egy számot átírni.
const CANCEL_DEADLINE_HOURS = 24;

// Foglalás megtekintő oldal (/bookings/<azonosító>).
// Foglalás után ide érkezik a látogató, és a "Foglalásom" keresésből is ide jut.
// Aktív és lemondott foglalást is mutat.
export default async function BookingConfirmationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  // A foglalás a jegyeivel, az előadással és az eseménnyel együtt
  const booking = await prisma.booking.findUnique({
    where: { id },
    include: {
      tickets: {
        orderBy: { seatNumber: 'asc' },
        include: { show: { include: { event: true } } },
      },
    },
  });

  if (!booking) {
    notFound();
  }

  const cancelled = booking.status === 'CANCELLED';
  // A lemondott foglalás adatai a lemondáskor elmentett pillanatképből jönnek,
  // mert a székei már felszabadultak
  const snap = cancelled ? parseSnapshot(booking.snapshot) : null;

  // Egy foglalás egy előadásra szól, ezért elég az első jegy előadását venni
  const show = booking.tickets[0]?.show;
  const title = snap?.eventTitle || show?.event.title || '';
  const startTime = snap?.startTime ? new Date(snap.startTime) : show?.startTime ?? null;
  const location = snap?.location || show?.location || '';
  const seatsText = snap
    ? snap.seats.map((s) => s.label).join(', ')
    : booking.tickets.map((t) => t.seatNumber).join(', ');
  const total = snap ? snap.total : booking.tickets.reduce((sum, t) => sum + t.price, 0);
  // A látogató számára megjelenő rövid azonosító: a hosszú belső azonosító első 8 karaktere
  const code = booking.id.slice(0, 8).toUpperCase();

  // A lemondás határideje: az előadás kezdete mínusz a megengedett órák
  const deadline = startTime
    ? new Date(startTime.getTime() - CANCEL_DEADLINE_HOURS * 60 * 60 * 1000)
    : null;
  // Ez csak a megjelenítést vezérli (gomb vagy tájékoztató szöveg).
  // A tényleges ellenőrzést a szerver is elvégzi lent, a Server Actionben.
  const canCancel = !cancelled && (deadline ? Date.now() < deadline.getTime() : true);

  // SERVER ACTION: a látogató lemondja a saját foglalását
  async function cancelOwnBooking() {
    'use server';

    // A feltételeket itt, a szerveren is ellenőrizzük, nem csak a gomb elrejtésével:
    // a gombot nem látó felhasználó is küldhetne kérést, ezért a szerveren kell eldönteni.
    const current = await prisma.booking.findUnique({
      where: { id },
      include: { tickets: { include: { show: true } } },
    });
    // Nem létező vagy már lemondott foglalást nem lehet lemondani
    if (!current || current.status !== 'CONFIRMED') redirect(`/bookings/${id}`);

    const start = current.tickets[0]?.show.startTime;
    if (
      start &&
      Date.now() >= start.getTime() - CANCEL_DEADLINE_HOURS * 60 * 60 * 1000
    ) {
      // Lejárt a határidő: nem mondható le, vissza a foglalás oldalára
      redirect(`/bookings/${id}`);
    }

    // Tranzakcióban: a foglalás adatainak mentése, a székek felszabadítása
    // és a "lemondott" státusz együtt sikerül vagy együtt marad el
    await prisma.$transaction((tx) => cancelBookingTx(tx, id, 'VISITOR'));

    revalidatePath('/admin');
    revalidatePath(`/bookings/${id}`);
    redirect(`/bookings/${id}`);
  }

  return (
    <main className="min-h-screen bg-gray-50 p-8 flex flex-col items-center">
      <div className="w-full max-w-xl bg-white p-8 rounded-xl shadow-sm border border-gray-100">
        <div className="text-center">
          <div className="text-5xl mb-2">{cancelled ? '❌' : '✅'}</div>
          <h1 className="text-2xl font-bold text-gray-900">
            {cancelled ? 'Foglalás lemondva' : 'Foglalás megerősítve'}
          </h1>
          <p className="text-gray-500 mt-1">Foglalási azonosító</p>
          <p
            className={`text-3xl font-mono font-bold mt-1 ${
              cancelled ? 'text-gray-400 line-through' : 'text-indigo-700'
            }`}
          >
            #{code}
          </p>
          {cancelled ? (
            <p className="text-sm text-red-600 mt-2">
              Lemondva:{' '}
              {booking.cancelledAt &&
                new Date(booking.cancelledAt).toLocaleString('hu-HU', {
                  dateStyle: 'long',
                  timeStyle: 'short',
                })}{' '}
              ({cancelledByLabel(booking.cancelledBy)})
            </p>
          ) : (
            <p className="text-xs text-gray-400 mt-2">
              Jegyezd meg az azonosítót, később ezzel és az e-mail címeddel tudod megnézni a foglalást.
            </p>
          )}
        </div>

        <hr className="my-6 border-gray-100" />

        {title && (
          <div className="mb-4">
            <p className="text-lg font-semibold text-gray-800">{title}</p>
            {startTime && (
              <p className="text-sm text-gray-500">
                {startTime.toLocaleString('hu-HU', { dateStyle: 'full', timeStyle: 'short' })}
                {location && ` • ${location}`}
              </p>
            )}
          </div>
        )}

        <div className="space-y-2 text-sm text-gray-700">
          <p>
            <span className="font-semibold">Név:</span> {booking.customerName}
          </p>
          <p>
            <span className="font-semibold">E-mail:</span> {booking.email}
          </p>
          <div>
          <p className="font-semibold">Székek:</p>
          {seatsText ? (
            <ul className="mt-1 max-h-64 overflow-y-auto list-disc pl-5 space-y-1">
              {seatsText.split(', ').map((seat) => (
                <li key={seat}>{seat}</li>
              ))}
            </ul>
          ) : (
            <p>-</p>
          )}
        </div>
          <p className="text-base font-bold text-gray-900 pt-2">Végösszeg: {total} Ft</p>
        </div>

        <hr className="my-6 border-gray-100" />

        {/* LEMONDÁS: a határidőn belül gomb, azon túl tájékoztató szöveg, lemondott foglalásnál semmi */}
        {cancelled ? (
          <p className="text-sm text-gray-500 bg-gray-50 border rounded-lg p-3">
            Ez a foglalás le van mondva, a székei újra szabadok. Új foglaláshoz válassz egy előadást a
            főoldalon.
          </p>
        ) : canCancel ? (
          <div>
            <p className="text-sm text-gray-600 mb-3">
              A foglalás ingyenesen lemondható{' '}
              {deadline &&
                deadline.toLocaleString('hu-HU', { dateStyle: 'long', timeStyle: 'short' })}
              -ig ({CANCEL_DEADLINE_HOURS} órával az előadás kezdete előtt).
            </p>
            <form action={cancelOwnBooking}>
              <ConfirmButton
                label="Foglalás lemondása"
                title="Biztosan lemondod a foglalást?"
                message={`A(z) #${code} foglalás lemondott állapotba kerül, a székek újra szabadok lesznek. Ez nem vonható vissza.`}
                confirmLabel="Igen, lemondom"
                className="w-full text-red-600 hover:text-white hover:bg-red-600 border border-red-300 px-4 py-2.5 rounded-lg text-sm font-semibold transition"
              />
            </form>
          </div>
        ) : (
          <p className="text-sm text-gray-500 bg-gray-50 border rounded-lg p-3">
            Ez a foglalás már nem mondható le online, mert az előadás kezdetéig kevesebb mint{' '}
            {CANCEL_DEADLINE_HOURS} óra van hátra, vagy az előadás már lezajlott.
          </p>
        )}

        <Link
          href="/"
          className="block text-center w-full bg-indigo-600 text-white py-3 rounded-lg font-bold hover:bg-indigo-700 transition mt-6"
        >
          Vissza a főoldalra
        </Link>
      </div>
    </main>
  );
}