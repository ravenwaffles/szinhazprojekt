import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import ConfirmButton from '@/app/components/ConfirmButton';

// Lemondási feltétel. Az előadás kezdete előtt legalább ennyi órával lehet lemondani.
// Ha a szabály változik, elég ezt az egy számot átírni.
// Alapból 24 órával, azaz 1 nappal az aktuális előadás előtt lehet lemondani a foglalást.
const CANCEL_DEADLINE_HOURS = 24;

// Foglalás visszaigazoló és megtekintő oldal (/bookings/<azonosító>).
// Foglalás után ide érkezik a látogató, és a "Foglalásom" keresésből is ide jut.
export default async function BookingConfirmationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  // A foglalás a jegyekkel, az előadással és az eseménnyel együtt.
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

  // Egy foglalás egy előadásra szól, ezért elég az első jegy előadását venni.
  const show = booking.tickets[0]?.show;
  const total = booking.tickets.reduce((sum, t) => sum + t.price, 0);

  // A látogató számára megjelenő rövid azonosító, a hosszú belső azonosító első 8 karaktere.
  const code = booking.id.slice(0, 8).toUpperCase();

  // A lemondás határideje, az előadás kezdete mínusz a megengedett órák, alapból 24 fent.
  const deadline = show
    ? new Date(show.startTime.getTime() - CANCEL_DEADLINE_HOURS * 60 * 60 * 1000)
    : null;

  // Ez a rész csak a megjelenítést vezérli.
  // A tényleges ellenőrzést a szerver is elvégzi lent, a suerver functionben.
  const canCancel = deadline ? Date.now() < deadline.getTime() : true;

  // Szerver function. A látogató lemondja a saját foglalását.
  async function cancelOwnBooking() {
    'use server';

    // A határidőt itt, a szerveren is ellenőrizzük.
    const current = await prisma.booking.findUnique({
      where: { id },
      include: { tickets: { include: { show: true } } },
    });

    // Ha a foglalás közben már nem létezik, nincs mit lemondani.
    if (!current) redirect('/my-booking?cancelled=1');

    const start = current.tickets[0]?.show.startTime;
    if (
      start &&
      Date.now() >= start.getTime() - CANCEL_DEADLINE_HOURS * 60 * 60 * 1000
    ) {

      // Ha lejárt a határidő, nem mondható le a foglalás, ezért a felhasználó visszakerül a foglalás oldalára.
      redirect(`/bookings/${id}`);
    }

    // A székek felszabadítása és a foglalás törlése egyszerre történik, elkerülve a félig törölt adatokat ha esetleg valami félremegy. 
    await prisma.$transaction([
      prisma.ticket.updateMany({
        where: { bookingId: id },
        data: { status: 'FREE', bookingId: null },
      }),
      prisma.booking.delete({ where: { id } }),
    ]);

    revalidatePath('/admin');
    redirect('/my-booking?cancelled=1');
  }

  return (
    <main className="min-h-screen bg-gray-50 p-8 flex flex-col items-center">
      <div className="w-full max-w-xl bg-white p-8 rounded-xl shadow-sm border border-gray-100">
        <div className="text-center">
          <div className="text-5xl mb-2">✅</div>
          <h1 className="text-2xl font-bold text-gray-900">Foglalás megerősítve</h1>
          <p className="text-gray-500 mt-1">Foglalási azonosító</p>
          <p className="text-3xl font-mono font-bold text-indigo-700 mt-1">#{code}</p>
          <p className="text-xs text-gray-400 mt-2">
            Jegyezd meg az azonosítót, később ezzel és az e-mail címeddel tudod megnézni a foglalást.
          </p>
        </div>

        <hr className="my-6 border-gray-100" />

        {show && (
          <div className="mb-4">
            <p className="text-lg font-semibold text-gray-800">{show.event.title}</p>
            <p className="text-sm text-gray-500">
              {new Date(show.startTime).toLocaleString('hu-HU', {
                dateStyle: 'full',
                timeStyle: 'short',
              })}{' '}
              • {show.location}
            </p>
          </div>
        )}

        <div className="space-y-2 text-sm text-gray-700">
          <p>
            <span className="font-semibold">Név:</span> {booking.customerName}
          </p>
          <p>
            <span className="font-semibold">E-mail:</span> {booking.email}
          </p>
          <p>
            <span className="font-semibold">Székek:</span>{' '}
            {booking.tickets.map((t) => t.seatNumber).join(', ')}
          </p>
          <p className="text-base font-bold text-gray-900 pt-2">Végösszeg: {total} Ft</p>
        </div>

        <hr className="my-6 border-gray-100" />

        {/* LEMONDÁS: a határidőn belül gomb, azon túl tájékoztató szöveg */}
        {canCancel ? (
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
                message={`A(z) #${code} foglalás törlődik, a székek újra szabadok lesznek. Ez nem vonható vissza.`}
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