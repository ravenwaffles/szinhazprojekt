import { prisma } from '@/lib/prisma';
import Link from 'next/link';

// Mindig friss adatot kér az adatbázisból, nem tárolja el az oldalt előre.
export const dynamic = 'force-dynamic';

// Főoldal. Az összes meghirdetett esemény kártyákon, egyelőre design nélkül.
export default async function HomePage() {
  const events = await prisma.event.findMany();

  return (
    <main className="min-h-screen bg-gray-50 p-8 flex flex-col items-center">
      <div className="w-full max-w-4xl">
        <h1 className="text-3xl font-bold mb-6 text-indigo-900 text-center md:text-left">
          Színházi és Koncertjegy-foglaló
        </h1>

        {/* A már meglévő foglalás megkereséséhez (azonosító + e-mail) */}
        <Link href="/my-booking" className="text-sm text-indigo-600 hover:underline">
          Foglalásom megtekintése →
        </Link>

        {/* Ha még nincs esemény, tájékoztató üzenetet mutat */}
        {events.length === 0 ? (
          <div className="bg-white border border-gray-200 p-8 rounded-xl shadow-sm text-center">
            <p className="text-gray-600 text-lg">Még nincsenek feltöltött események az adatbázisban.</p>
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {events.map((event) => (
              // Az egész kártya kattintható, az esemény adatlapjára visz
              <Link key={event.id} href={`/events/${event.id}`}>
                <div className="border p-6 rounded-xl shadow-sm bg-white hover:shadow-md transition cursor-pointer h-full flex flex-col justify-between">
                  <div>
                    <span className="text-xs uppercase tracking-wider font-bold text-indigo-600 bg-indigo-50 px-2 py-1 rounded">
                      {event.category}
                    </span>
                    <h2 className="text-xl font-bold mt-3 text-gray-800">{event.title}</h2>
                    <p className="text-gray-600 mt-2 text-sm leading-relaxed">{event.description}</p>
                  </div>
                  <div className="mt-4 text-sm text-indigo-600 font-semibold flex items-center">
                    Időpontok és jegyek →
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}