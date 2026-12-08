import { prisma } from '@/lib/prisma';

const fmtDate = (d: Date) =>
  d.toLocaleString('hu-HU', { timeZone: 'Europe/Budapest', dateStyle: 'medium', timeStyle: 'short' });

// Előadások foglaltsága eseményenként csoportosítva, időrendben:
// felül az az esemény, amelynek a legközelebbi előadása a legkorábbi,
// a csak múltbeli előadással rendelkezők a lista végére kerülnek.
export default async function OccupancyList() {
  const events = await prisma.event.findMany({
    where: { shows: { some: {} } },
    include: {
      shows: {
        orderBy: { startTime: 'asc' },
        include: {
          _count: { select: { tickets: true } },
          tickets: { where: { status: 'BOOKED' }, select: { id: true } },
        },
      },
    },
  });

  const now = Date.now();

  // Egy esemény rendezési kulcsa: a legközelebbi jövőbeli előadása,
  // ennek hiányában a legutóbbi (a lezajlottak közül a frissebb kerül előrébb)
  const withKey = events.map((event) => {
    const next = event.shows.find((s) => s.startTime.getTime() >= now);
    const last = event.shows[event.shows.length - 1];
    return {
      event,
      next,
      past: next ? 0 : 1,
      time: next ? next.startTime.getTime() : -last.startTime.getTime(),
    };
  });
  withKey.sort((a, b) => a.past - b.past || a.time - b.time);

  return (
    <div className="space-y-4">
      {withKey.map(({ event, next }) => (
        <details key={event.id} className="bg-white border rounded-xl">
          <summary className="cursor-pointer p-5 font-semibold text-gray-800">
            {event.title}
            <span className="ml-2 text-sm font-normal text-gray-500">
              {event.shows.length} előadás •{' '}
              {next ? `következő: ${fmtDate(next.startTime)}` : 'lezajlott'}
            </span>
          </summary>

          <div className="grid gap-4 md:grid-cols-2 p-5 pt-0">
            {event.shows.map((show) => {
              const booked = show.tickets.length;
              const total = show._count.tickets;
              const percent = total ? Math.round((booked / total) * 100) : 0;
              const isPast = show.startTime.getTime() < now;

              return (
                <div key={show.id} className={`border rounded-xl p-4 ${isPast ? 'opacity-60' : ''}`}>
                  <p className="text-sm text-gray-600">
                    {fmtDate(show.startTime)} • {show.location}
                    {isPast && ' • lezajlott'}
                  </p>
                  <div className="mt-3 h-2 rounded-full bg-gray-100 overflow-hidden">
                    <div className="h-full bg-indigo-600" style={{ width: `${percent}%` }} />
                  </div>
                  <p className="mt-2 text-sm text-gray-700">
                    {booked} / {total} hely foglalt ({percent}%)
                  </p>
                </div>
              );
            })}
          </div>
        </details>
      ))}
    </div>
  );
}