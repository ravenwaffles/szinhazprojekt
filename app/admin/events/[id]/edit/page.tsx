import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';

// Az időpontokat magyar idő szerint kezeljük, akkor is, ha a szerver UTC-ben fut.
const TZ = 'Europe/Budapest';

// Date → "2027-01-22T19:00" (a datetime-local mező formátuma, budapesti idő szerint)
function toInputValue(d: Date) {
  return d.toLocaleString('sv-SE', { timeZone: TZ }).slice(0, 16).replace(' ', 'T');
}

// "2027-01-22T19:00" (budapesti idő) → valódi időpont (Date)
function fromInputValue(value: string) {
  const asUtc = new Date(`${value}:00Z`);
  if (Number.isNaN(asUtc.getTime())) return null;
  // Mennyivel tér el ebben a pillanatban a budapesti idő az UTC-től (téli/nyári időszámítás)
  const inBudapest = new Date(asUtc.toLocaleString('sv-SE', { timeZone: TZ }).replace(' ', 'T') + 'Z');
  const offset = inBudapest.getTime() - asUtc.getTime();
  return new Date(asUtc.getTime() - offset);
}

// Esemény szerkesztése: cím, kategória, leírás, valamint az előadások időpontja és helyszíne.
export default async function EditEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  await requireAdmin();

  const { id } = await params;
  const { error } = await searchParams;

  const event = await prisma.event.findUnique({
    where: { id },
    include: { shows: { orderBy: { startTime: 'asc' } } },
  });
  if (!event) notFound();

  // SERVER ACTION: az esemény és az előadásai mentése
  async function updateEvent(formData: FormData) {
    'use server';
    // A Server Action közvetlenül is hívható, ezért itt is ellenőrizzük a belépést
    await requireAdmin();

    const title = String(formData.get('title') ?? '').trim();
    const category = String(formData.get('category') ?? '').trim();
    const description = String(formData.get('description') ?? '').trim();

    if (!title || !category) {
      redirect(`/admin/events/${id}/edit?error=missing`);
    }

    // Az előadások mezői "show-<id>-startTime" és "show-<id>-location" néven érkeznek
    const shows = await prisma.show.findMany({ where: { eventId: id }, select: { id: true } });
    const showUpdates = [];
    for (const s of shows) {
      const startRaw = String(formData.get(`show-${s.id}-startTime`) ?? '');
      const location = String(formData.get(`show-${s.id}-location`) ?? '').trim();
      const startTime = fromInputValue(startRaw);
      if (!startTime || !location) {
        redirect(`/admin/events/${id}/edit?error=show`);
      }
      showUpdates.push({ id: s.id, startTime, location });
    }

    // Minden egy tranzakcióban: vagy minden mentődik, vagy semmi
    await prisma.$transaction([
      prisma.event.update({ where: { id }, data: { title, category, description } }),
      ...showUpdates.map((s) =>
        prisma.show.update({
          where: { id: s.id },
          data: { startTime: s.startTime, location: s.location },
        })
      ),
    ]);

    revalidatePath('/');
    revalidatePath('/admin');
    revalidatePath(`/events/${id}`);
    redirect('/admin');
  }

  const input =
    'w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-gray-800 focus:outline-none focus:border-indigo-600';
  const label = 'block text-sm font-semibold text-gray-700 mb-1';

  return (
    <main className="min-h-screen bg-gray-50 p-8 flex flex-col items-center">
      <div className="w-full max-w-3xl">
        <Link href="/admin" className="text-indigo-600 hover:text-indigo-800 text-sm font-semibold">
          ← Vissza az admin felületre
        </Link>
        <h1 className="text-3xl font-bold text-indigo-900 mt-3 mb-8">Esemény szerkesztése</h1>

        {error && (
          <div className="mb-6 rounded-lg border border-red-300 bg-red-100 text-red-700 px-4 py-3 text-sm">
            {error === 'show'
              ? 'Minden előadásnak adj meg érvényes időpontot és helyszínt.'
              : 'A cím és a kategória megadása kötelező.'}
          </div>
        )}

        <form action={updateEvent} className="space-y-8">
          {/* ESEMÉNY ADATAI */}
          <section className="bg-white border rounded-xl p-6 space-y-5">
            <div>
              <label htmlFor="title" className={label}>Cím</label>
              <input id="title" name="title" defaultValue={event.title} required className={input} />
            </div>
            <div>
              <label htmlFor="category" className={label}>Kategória</label>
              <input
                id="category"
                name="category"
                defaultValue={event.category}
                list="categories"
                required
                className={input}
              />
              <datalist id="categories">
                <option value="színház" />
                <option value="koncert" />
              </datalist>
            </div>
            <div>
              <label htmlFor="description" className={label}>Leírás</label>
              <textarea
                id="description"
                name="description"
                defaultValue={event.description ?? ''}
                rows={5}
                className={input}
              />
            </div>
          </section>

          {/* ELŐADÁSOK: időpont és helyszín módosítása */}
          <section>
            <h2 className="text-xl font-bold text-gray-800 mb-1">Előadások ({event.shows.length})</h2>
            <p className="text-sm text-gray-500 mb-3">
              A székek és a meglévő foglalások nem változnak, csak az időpont és a helyszín.
            </p>
            {event.shows.length === 0 ? (
              <div className="bg-white border rounded-xl p-6 text-center text-gray-500">
                Ehhez az eseményhez nincs előadás.
              </div>
            ) : (
              <div className="bg-white border rounded-xl divide-y">
                {event.shows.map((show, i) => (
                  <div key={show.id} className="p-5 grid gap-4 md:grid-cols-[auto_1fr_2fr] md:items-end">
                    <span className="text-sm font-semibold text-gray-500 md:pb-2">{i + 1}.</span>
                    <div>
                      <label htmlFor={`show-${show.id}-startTime`} className={label}>Időpont</label>
                      <input
                        type="datetime-local"
                        id={`show-${show.id}-startTime`}
                        name={`show-${show.id}-startTime`}
                        defaultValue={toInputValue(show.startTime)}
                        required
                        className={input}
                      />
                    </div>
                    <div>
                      <label htmlFor={`show-${show.id}-location`} className={label}>Helyszín</label>
                      <input
                        id={`show-${show.id}-location`}
                        name={`show-${show.id}-location`}
                        defaultValue={show.location}
                        required
                        className={input}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="flex justify-end gap-3">
            <Link
              href="/admin"
              className="px-4 py-2 rounded-lg text-sm font-semibold border border-gray-300 text-gray-600 hover:bg-gray-100"
            >
              Mégse
            </Link>
            <button
              type="submit"
              className="bg-indigo-600 text-white px-5 py-2 rounded-lg text-sm font-semibold hover:bg-indigo-700 transition"
            >
              Mentés
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}