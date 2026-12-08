import { prisma } from '@/lib/prisma';

export default async function OccupancyList() {
  const events = await prisma.event.findMany({
    where: { shows: { some: {} } },
    orderBy: { title: 'asc' },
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

  return (
    <div className="space-y-4">
      {events.map((event) => (
        <details key={event.id} className="bg-white border rounded-xl">
          <summary className="cursor-pointer p-5 font-semibold text-gray-800">
            {event.title}
            <span className="ml-2 text-sm font-normal text-gray-500">
              {event.shows.length} előadás
            </span>
          </summary>

          <div className="grid gap-4 md:grid-cols-2 p-5 pt-0">
            {event.shows.map((show) => {
              const booked = show.tickets.length;
              const total = show._count.tickets;
              const percent = total ? Math.round((booked / total) * 100) : 0;

              return (
                <div key={show.id} className="border rounded-xl p-4">
                  <p className="text-sm text-gray-600">
                    {show.startTime.toLocaleString('hu-HU', {
                      timeZone: 'Europe/Budapest',
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}{' '}
                    • {show.location}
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