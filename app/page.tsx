import { prisma } from '@/lib/prisma';
import Link from 'next/link';

// Mindig friss adatot kér az adatbázisból, nem tárolja el az oldalt előre.
export const dynamic = 'force-dynamic';

// A dátumokat mindig magyar idő szerint írjuk ki (a szerver lehet UTC-ben is)
const TZ = 'Europe/Budapest';
const fmt = (d: Date, opts: Intl.DateTimeFormatOptions) =>
  d.toLocaleString('hu-HU', { timeZone: TZ, ...opts });

const dateOf = (d: Date) => fmt(d, { year: 'numeric', month: 'short', day: 'numeric' }); // pl. "2026. okt. 10."
const weekdayOf = (d: Date) => fmt(d, { weekday: 'long' });
const timeOf = (d: Date) => fmt(d, { hour: '2-digit', minute: '2-digit' });

// Szabad helyek alapján rövid, látogatóknak szóló jelzés
function seatInfo(tickets: { status: string }[]) {
  const total = tickets.length;
  const free = tickets.filter((t) => t.status !== 'BOOKED').length;
  if (total === 0) return { label: 'Helyek hamarosan', tone: 'text-gray-500' };
  if (free === 0) return { label: 'Telt ház', tone: 'text-red-500' };
  if (free / total <= 0.2) return { label: `Utolsó ${free} hely`, tone: 'text-indigo-500' };
  return { label: `${free} szabad hely`, tone: 'text-gray-500' };
}

// Főoldal: műsorlap jegy formájú sorokkal, a legközelebbi előadás kiemelve.
export default async function HomePage() {
  const now = new Date();

  // Az események a jövőbeli előadásaikkal, időrendben; a jegyekből csak az állapot kell
  const events = await prisma.event.findMany({
    include: {
      shows: {
        where: { startTime: { gte: now } },
        orderBy: { startTime: 'asc' },
        include: { tickets: { select: { status: true } } },
      },
    },
  });

  // Van kiírt időpontja → műsorrend; nincs → külön, visszafogott blokk
  const upcoming = events
    .filter((e) => e.shows.length > 0)
    .sort((a, b) => a.shows[0].startTime.getTime() - b.shows[0].startTime.getTime());
  const unscheduled = events.filter((e) => e.shows.length === 0);
  const [featured, ...rest] = upcoming;

  return (
    <main className="min-h-screen bg-gray-50 px-5 py-10 md:px-8 flex flex-col items-center">
      <div className="w-full max-w-4xl">
        {/* FEJLÉC */}
        <header className="flex flex-wrap items-end justify-between gap-4 mb-10">
          <div>
            <h1 className="text-3xl md:text-4xl font-bold text-indigo-900">
              Pannon Színházi és Koncertjegy-foglaló
            </h1>
            <p className="mt-2 text-gray-600">
              Válassz előadást, és foglald le a helyed néhány kattintással.
            </p>
          </div>
          <Link
            href="/my-booking"
            className="text-sm font-semibold text-gray-700 border border-gray-300 px-4 py-2 rounded-lg hover:border-indigo-600 hover:text-indigo-600 transition"
          >
            Foglalásom megtekintése
          </Link>
        </header>

        {events.length === 0 && (
          <div className="bg-white border border-gray-200 p-10 rounded-xl text-center">
            <p className="text-gray-600 text-lg">Hamarosan érkeznek az első előadások.</p>
          </div>
        )}

        {/* KIEMELT: a legközelebbi előadás nagy jegyként */}
        {featured && (
          <section className="mb-12" aria-label="Legközelebbi előadás">
            <p className="text-sm font-semibold text-indigo-600 mb-3">Legközelebb műsoron</p>
            <Link
              href={`/events/${featured.id}`}
              className="group relative flex flex-col md:flex-row bg-white border border-gray-200 rounded-2xl overflow-hidden hover:border-indigo-600 transition"
            >
              {/* Jegy törzse */}
              <div className="flex-1 p-7 md:p-10">
                <span className="text-xs font-bold text-indigo-600 bg-indigo-50 px-2 py-1 rounded">
                  {featured.category}
                </span>
                <h2 className="mt-4 text-4xl md:text-5xl font-bold text-gray-900 leading-tight">
                  {featured.title}
                </h2>
                <p className="mt-4 text-gray-600 leading-relaxed line-clamp-3 max-w-prose">
                  {featured.description}
                </p>
                {featured.shows.length > 1 && (
                  <p className="mt-4 text-sm text-gray-500">
                    + {featured.shows.length - 1} további időpont
                  </p>
                )}
              </div>

              {/* Perforált elválasztó a jegy és a szelvény között */}
              <div className="relative md:w-0 border-t-2 md:border-t-0 md:border-l-2 border-dashed border-gray-300">
                <span className="absolute -left-3 -top-3 md:left-auto md:-right-3 md:-top-3 h-6 w-6 rounded-full bg-gray-50" />
                <span className="absolute -right-3 -top-3 md:-right-3 md:top-auto md:-bottom-3 h-6 w-6 rounded-full bg-gray-50" />
              </div>

              {/* Szelvény: dátum, időpont, helyszín */}
              <FeaturedStub show={featured.shows[0]} />
            </Link>
          </section>
        )}

        {/* MŰSORREND: a többi előadás jegysorokban, időrendben */}
        {rest.length > 0 && (
          <section className="mb-12" aria-label="Műsorrend">
            <h2 className="text-2xl font-bold text-gray-800 mb-4">Műsorrend</h2>
            <ul className="space-y-4">
              {rest.map((event) => {
                const next = event.shows[0];
                const seats = seatInfo(next.tickets);
                return (
                  <li key={event.id}>
                    <Link
                      href={`/events/${event.id}`}
                      className="group flex bg-white border border-gray-200 rounded-xl overflow-hidden hover:border-indigo-600 transition"
                    >
                      {/* Dátum-szelvény */}
                      <div className="w-36 md:w-40 shrink-0 flex flex-col items-center justify-center py-5 px-3 bg-gray-100 text-center">
                        <span className="text-lg font-bold text-gray-900 whitespace-nowrap">
                          {dateOf(next.startTime)}
                        </span>
                        <span className="text-sm text-gray-500">{timeOf(next.startTime)}</span>
                      </div>
                      <div className="relative border-l-2 border-dashed border-gray-300">
                        <span className="absolute -left-2 -top-2 h-4 w-4 rounded-full bg-gray-50" />
                        <span className="absolute -left-2 -bottom-2 h-4 w-4 rounded-full bg-gray-50" />
                      </div>

                      {/* Előadás adatai */}
                      <div className="flex-1 min-w-0 p-5">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                          <h3 className="text-xl font-bold text-gray-800 group-hover:text-indigo-600 transition">
                            {event.title}
                          </h3>
                          <span className={`text-sm font-semibold ${seats.tone}`}>{seats.label}</span>
                        </div>
                        <p className="mt-1 text-sm text-gray-500">
                          {event.category} • {weekdayOf(next.startTime)} • {next.location}
                          {event.shows.length > 1 && ` • +${event.shows.length - 1} időpont`}
                        </p>
                        <p className="mt-2 text-sm text-gray-600 leading-relaxed line-clamp-2">
                          {event.description}
                        </p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* IDŐPONT NÉLKÜL: események, amelyeknek most nincs jövőbeli előadása */}
        {unscheduled.length > 0 && (
          <section aria-label="Időpont nélküli előadások">
            <h2 className="text-lg font-bold text-gray-700 mb-1">Hamarosan újra műsoron</h2>
            <p className="text-sm text-gray-500 mb-4">Ezekre jelenleg nincs meghirdetett időpont.</p>
            <div className="flex flex-wrap gap-2">
              {unscheduled.map((event) => (
                <Link
                  key={event.id}
                  href={`/events/${event.id}`}
                  className="text-sm text-gray-600 border border-gray-200 px-3 py-1.5 rounded-full hover:border-indigo-600 hover:text-indigo-600 transition"
                >
                  {event.title}
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

// A kiemelt jegy jobb oldali szelvénye
function FeaturedStub({
  show,
}: {
  show: { startTime: Date; location: string; tickets: { status: string }[] };
}) {
  const seats = seatInfo(show.tickets);
  return (
    <div className="md:w-72 shrink-0 p-7 md:p-8 flex md:flex-col items-center md:items-start justify-between gap-4 bg-gray-100">
      <div>
        <p className="text-2xl font-bold text-gray-900 whitespace-nowrap">
          {dateOf(show.startTime)}
        </p>
        <p className="mt-2 text-gray-700">
          <span className="capitalize">{weekdayOf(show.startTime)}</span>, {timeOf(show.startTime)}
        </p>
        <p className="text-gray-700">
          {show.location}
        </p>
        <p className={`mt-1 text-sm font-semibold ${seats.tone}`}>{seats.label}</p>
      </div>
      <span className="bg-indigo-600 text-white px-5 py-2.5 rounded-lg text-sm font-semibold group-hover:bg-indigo-700 transition whitespace-nowrap">
        Jegyet veszek
      </span>
    </div>
  );
}
