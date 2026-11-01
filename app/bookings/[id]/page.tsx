import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import { notFound } from 'next/navigation';

export default async function BookingConfirmationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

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

  const show = booking.tickets[0]?.show;
  const total = booking.tickets.reduce((sum, t) => sum + t.price, 0);
  const code = booking.id.slice(0, 8).toUpperCase();

  return (
    <main className="min-h-screen bg-gray-50 p-8 flex flex-col items-center">
      <div className="w-full max-w-xl bg-white p-8 rounded-xl shadow-sm border border-gray-100">
        <div className="text-center">
          <div className="text-5xl mb-2">✅</div>
          <h1 className="text-2xl font-bold text-gray-900">Sikeres foglalás!</h1>
          <p className="text-gray-500 mt-1">Foglalási azonosító</p>
          <p className="text-3xl font-mono font-bold text-indigo-700 mt-1">#{code}</p>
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

        <Link
          href="/"
          className="block text-center w-full bg-indigo-600 text-white py-3 rounded-lg font-bold hover:bg-indigo-700 transition mt-8"
        >
          Vissza a főoldalra
        </Link>
      </div>
    </main>
  );
}