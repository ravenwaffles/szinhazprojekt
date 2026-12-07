import Link from 'next/link';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { getVenue, venueSeats } from '@/lib/venues';
import LayoutEditor from '@/app/components/LayoutEditor';

// Új esemény létrehozása (/admin/events/new): az esemény adatai, az első előadás,
// a nézőtér-sablon, a jegykategóriák és a szekciók árai egyszerre.
export default async function NewEventPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireAdmin();
  const { error } = await searchParams;

  // SERVER ACTION: az esemény, az előadás és a székek létrehozása
  async function createEvent(formData: FormData) {
    'use server';
    // A Server Action közvetlenül is hívható, ezért itt is ellenőrizzük a belépést
    await requireAdmin();

    // Hiba esetén visszairányít az űrlapra a hibaüzenettel
    function fail(message: string): never {
      redirect(`/admin/events/new?error=${encodeURIComponent(message)}`);
    }

    const title = ((formData.get('title') as string) ?? '').trim();
    const description = ((formData.get('description') as string) ?? '').trim();
    const category = formData.get('category') as string;
    const imageUrl = ((formData.get('imageUrl') as string) ?? '').trim();
    const location = ((formData.get('location') as string) ?? '').trim();
    const startTime = formData.get('startTime') as string;

    if (!title || !description || !location || !startTime) {
      fail('Töltsd ki a címet, a leírást, az időpontot és a helyszínt.');
    }
    if (!['színház', 'koncert'].includes(category)) fail('Érvénytelen kategória.');

    const start = new Date(startTime);
    if (isNaN(start.getTime())) fail('Érvénytelen időpont.');
    if (start.getTime() <= Date.now()) fail('Az előadás időpontja nem lehet a múltban.');

    // Az ülésrend-szerkesztő adata (a böngészőből jön, ezért mindent a szerver is ellenőriz)
    let data: { venue?: unknown; categories?: unknown; assignments?: unknown } = {};
    try {
      data = JSON.parse(String(formData.get('layout') ?? ''));
    } catch {
      fail('Hibás ülésrend-adat, próbáld újra.');
    }

    const venue = getVenue(typeof data.venue === 'string' ? data.venue : '');
    if (!venue) fail('Válassz nézőtér-sablont.');

    // Jegykategóriák ellenőrzése
    const rawCats = Array.isArray(data.categories) ? data.categories : [];
    if (rawCats.length < 1 || rawCats.length > 10) fail('1 és 10 közötti jegykategóriát adj meg.');
    const categories = rawCats.map((c: { name?: unknown; price?: unknown }) => ({
      name: typeof c?.name === 'string' ? c.name.trim() : '',
      price: Number(c?.price),
    }));
    for (const c of categories) {
      if (!c.name || c.name.length > 30) {
        fail('Minden jegykategóriának legyen neve (legfeljebb 30 karakter).');
      }
      if (!Number.isInteger(c.price) || c.price < 0 || c.price > 1000000) {
        fail(`A(z) „${c.name}” kategória ára érvénytelen (0 és 1 000 000 Ft között, egész szám).`);
      }
    }
    if (new Set(categories.map((c) => c.name.toLowerCase())).size !== categories.length) {
      fail('A jegykategóriák nevei nem lehetnek azonosak.');
    }

    // Minden szekciónak kell kategória
    const assignments = (
      data.assignments && typeof data.assignments === 'object' ? data.assignments : {}
    ) as Record<string, unknown>;
    const zoneCategory = new Map<string, { name: string; price: number }>();
    for (const zone of venue.zones) {
      const idx = assignments[zone.id];
      if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0 || idx >= categories.length) {
        fail(`A(z) „${zone.name}” szekcióhoz nincs jegykategória rendelve.`);
      }
      zoneCategory.set(zone.id, categories[idx]);
    }

    // Az esemény, az előadás és az összes szék egy tranzakcióban jön létre:
    // ha bármi hibázik, semmi nem marad vissza félig kész állapotban.
    await prisma.$transaction(
      async (tx) => {
        const event = await tx.event.create({
          data: {
            title,
            description,
            category,
            imageUrl: imageUrl || null,
            shows: { create: { startTime: start, location, venue: venue.key } },
          },
          include: { shows: true },
        });
        const showId = event.shows[0].id;

        // Egy szék egy jegy-rekord: a szekció, a kategória, az ár és a térképi hely együtt tárolódik
        const tickets = venueSeats(venue).map((s) => {
          const cat = zoneCategory.get(s.zoneId)!;
          return {
            showId,
            seatNumber: `${s.zoneName} ${s.row}. sor ${s.seat}. szék`,
            price: cat.price,
            status: 'FREE',
            section: s.zoneName,
            tier: cat.name,
            col: 0,
            x: s.x,
            y: s.y,
          };
        });

        // Darabokban szúrjuk be, hogy a nagy termek se terheljék túl az adatbázist
        for (let i = 0; i < tickets.length; i += 500) {
          await tx.ticket.createMany({ data: tickets.slice(i, i + 500) });
        }
      },
      { timeout: 30000 }
    );

    revalidatePath('/');
    revalidatePath('/admin');
    redirect('/admin');
  }

  const input = 'w-full p-2.5 border rounded-lg bg-white text-sm';
  const label = 'block text-xs font-semibold text-gray-700 mb-1';

  return (
    <main className="min-h-screen bg-gray-50 p-8 flex flex-col items-center">
      <div className="w-full max-w-5xl bg-white p-8 rounded-xl shadow-sm border border-gray-100">
        <Link href="/admin" className="text-indigo-600 hover:text-indigo-800 text-sm font-semibold">
          ← Vissza az admin felületre
        </Link>
        <h1 className="text-2xl font-bold mt-3 mb-6 text-indigo-900">Új esemény létrehozása</h1>

        {error && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-lg mb-6 text-sm"
          >
            {error}
          </div>
        )}

        <form action={createEvent} className="space-y-4">
          <div>
            <label htmlFor="title" className={label}>Cím</label>
            <input id="title" name="title" required className={input} />
          </div>
          <div>
            <label htmlFor="description" className={label}>Leírás</label>
            <textarea id="description" name="description" required rows={3} className={input} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="category" className={label}>Kategória</label>
              <select id="category" name="category" className={input}>
                <option value="színház">Színház</option>
                <option value="koncert">Koncert</option>
              </select>
            </div>
            <div>
              <label htmlFor="imageUrl" className={label}>Kép URL (nem kötelező)</label>
              <input id="imageUrl" name="imageUrl" className={input} />
            </div>
          </div>

          <hr className="border-gray-100" />
          <h2 className="font-bold text-gray-800">Első előadás</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="startTime" className={label}>Időpont</label>
              <input id="startTime" type="datetime-local" name="startTime" required className={input} />
            </div>
            <div>
              <label htmlFor="location" className={label}>Helyszín</label>
              <input id="location" name="location" required placeholder="Nagyszínpad" className={input} />
            </div>
          </div>

          <hr className="border-gray-100" />
          <h2 className="font-bold text-gray-800">Ülésrend és jegyárak</h2>

          <LayoutEditor />

          <button
            type="submit"
            className="w-full bg-indigo-600 text-white py-3 rounded-lg font-bold hover:bg-indigo-700 transition"
          >
            Esemény létrehozása
          </button>
        </form>
      </div>
    </main>
  );
}