import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import { notFound } from 'next/navigation';

// Mindig friss adatot kérjen az adatbázisból, ne tárolja el az oldalt előre
export const dynamic = 'force-dynamic';

// Esemény adatlapja (/events/<azonosító>): az esemény adatai és az előadási időpontok.
export default async function EventDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  // Lekérjük az adott eseményt a hozzá tartozó előadási időpontokkal (shows).
  // A jegyeket is betöltjük, bár most nem jelenítjük meg (később a szabad helyek számához jó lehet).
  const event = await prisma.event.findUnique({
    where: { id },
    include: {
      shows: {
        include: {
          tickets: true,
        },
      },
    },
  });

  // Ha nincs ilyen azonosítójú esemény, 404-es oldalt mutat
  if (!event) {
    notFound();
  }

  return (
    <main className="min-h-screen bg-gray-50 p-8 flex flex-col items-center">
      <div className="w-full max-w-3xl bg-white p-8 rounded-xl shadow-sm border border-gray-100">
        <Link
          href="/"
          className="text-indigo-600 hover:text-indigo-800 text-sm font-semibold mb-4 inline-block"
        >
          ← Vissza az eseményekhez
        </Link>

        <span className="text-xs uppercase tracking-wider font-bold text-indigo-600 bg-indigo-50 px-2 py-1 rounded ml-3">
          {event.category}
        </span>

        <h1 className="text-3xl font-bold mt-2 text-gray-900">{event.title}</h1>
        <p className="text-gray-600 mt-4 leading-relaxed">{event.description}</p>

        <hr className="my-8 border-gray-100" />

        <h2 className="text-xl font-bold text-gray-800 mb-4">Elérhető előadások és időpontok</h2>

        {/* Ha nincs meghirdetett időpont, tájékoztató szöveget mutat */}
        {event.shows.length === 0 ? (
          <p className="text-gray-500 italic">Ehhez az eseményhez még nincs meghirdetve időpont.</p>
        ) : (
          <div className="space-y-4">
            {event.shows.map((show) => (
              <div
                key={show.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between p-4 border rounded-lg bg-gray-50 hover:bg-gray-100 transition"
              >
                <div>
                  <p className="font-semibold text-gray-800">
                    {new Date(show.startTime).toLocaleString('hu-HU', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </p>
                  <p className="text-sm text-gray-500">Helyszín: {show.location}</p>
                </div>

                {/* Az előadás ülésrendjére és foglalására visz */}
                <Link
                  href={`/shows/${show.id}`}
                  className="mt-3 sm:mt-0 bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-indigo-700 transition inline-block text-center"
                >
                  Jegyválasztás / Ülésrend
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}