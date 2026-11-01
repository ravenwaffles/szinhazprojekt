import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import SeatPicker from '@/app/components/SeatPicker';
import { revalidatePath } from 'next/cache';

export default async function ShowBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const { error } = await searchParams;

  const show = await prisma.show.findUnique({
    where: { id },
    include: {
      event: true,
      tickets: {
        orderBy: { seatNumber: 'asc' },
      },
    },
  });

  if (!show) {
    notFound();
  }

  // A legszélesebb sor székszáma alapján állítjuk a kártya szélességét
  const cols = Math.max(
    1,
    ...show.tickets.map((t) => Number(t.seatNumber.match(/\d+$/)?.[0] ?? 0))
  );
  const cardMaxWidth = Math.min(1400, Math.max(768, cols * 44 + 160));

  // SERVER ACTION: A foglalás elmentése az adatbázisban
  async function bookTickets(formData: FormData) {
    'use server';

    const ticketIdsRaw = formData.get('ticketIds') as string;
    const customerName = formData.get('customerName') as string;
    const email = formData.get('email') as string;

    if (!ticketIdsRaw || !customerName || !email) return;

    const ticketIds: string[] = JSON.parse(ticketIdsRaw);

    let bookingId: string | null = null;

    try {
      // Tranzakció: ha bármelyik szék közben foglalt lett, az egész visszagörgetődik
      bookingId = await prisma.$transaction(async (tx) => {
        const booking = await tx.booking.create({
          data: { customerName, email },
        });

        const result = await tx.ticket.updateMany({
          where: { id: { in: ticketIds }, status: 'FREE' },
          data: { status: 'BOOKED', bookingId: booking.id },
        });

        if (result.count !== ticketIds.length) {
          throw new Error('CONFLICT');
        }

        return booking.id;
      });
    } catch {
      bookingId = null;
    }

    revalidatePath(`/shows/${id}`);

    if (!bookingId) {
      redirect(`/shows/${id}?error=conflict`);
    }
    redirect(`/bookings/${bookingId}`);
  }

  return (
    <main className="min-h-screen bg-gray-50 p-8 flex flex-col items-center">
      <div
        className="w-full bg-white p-8 rounded-xl shadow-sm border border-gray-100"
        style={{ maxWidth: `${cardMaxWidth}px` }}
      >
        <Link
          href={`/events/${show.eventId}`}
          className="text-indigo-600 hover:text-indigo-800 text-sm font-semibold mb-4 inline-block"
        >
          ← Vissza az előadás adatlapjára
        </Link>

        <h1 className="text-2xl font-bold text-gray-900">{show.event.title}</h1>
        <p className="text-sm text-gray-500 mt-1">
          {new Date(show.startTime).toLocaleString('hu-HU', {
            dateStyle: 'full',
            timeStyle: 'short',
          })}{' '}
          • {show.location}
        </p>

        <hr className="my-6 border-gray-100" />

        {error === 'conflict' && (
          <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-lg mb-6 text-sm">
            Sajnos valamelyik kiválasztott szék időközben foglalt lett. Kérlek, válassz másikat!
          </div>
        )}

        <SeatPicker tickets={show.tickets} bookTicketsAction={bookTickets} />

        {/* JELMAGYARÁZAT */}
        <div className="flex gap-6 justify-center text-sm text-gray-600 pt-6 mt-6 border-t border-gray-100">
          <div className="flex items-center gap-2">
            <span className="w-4 h-4 bg-indigo-50 border border-indigo-200 rounded"></span>
            <span>Szabad</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-4 h-4 bg-indigo-600 border border-indigo-700 rounded"></span>
            <span>Kijelölt</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-4 h-4 bg-gray-200 border border-gray-300 rounded"></span>
            <span>Foglalt</span>
          </div>
        </div>
      </div>
    </main>
  );
}