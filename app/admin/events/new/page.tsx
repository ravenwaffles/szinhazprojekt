import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { cancelBookingTx } from '@/lib/booking';
import { getVenue, venueSeats, type Venue } from '@/lib/venues';
import LayoutEditor from '@/app/components/LayoutEditor';
import ShowFields, { type ShowFieldValue } from '@/app/components/ShowFields';

// Az időpontokat magyar idő szerint értelmezzük, akkor is, ha a szerver UTC-ben fut.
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
  return new Date(asUtc.getTime() - (inBudapest.getTime() - asUtc.getTime()));
}

// Egy eseményhez legfeljebb ennyi előadás tartozhat
const MAX_SHOWS = 20;

type Category = { name: string; price: number };
type LayoutInitial = { venue: string; categories: Category[]; assignments: Record<string, number> };

// Egy előadás székei a nézőtér-sablon és a szekciók kategóriái alapján
function buildTickets(venue: Venue, zoneCategory: Map<string, Category>, showId: string) {
  return venueSeats(venue).map((s) => {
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
}

// Esemény létrehozása (/admin/events/new) és szerkesztése (/admin/events/new?id=...)
// ugyanazzal az űrlappal. Szerkesztésnél minden mező előre ki van töltve.
export default async function EventFormPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; id?: string }>;
}) {
  await requireAdmin();
  const { error, id: editId } = await searchParams;

  // SZERKESZTÉS: a meglévő esemény adatainak betöltése az űrlaphoz
  let existing: {
    id: string;
    title: string;
    description: string;
    category: string;
    imageUrl: string;
    shows: ShowFieldValue[];
    layout: LayoutInitial | null;
    hasBookings: boolean;
  } | null = null;

  if (editId) {
    const event = await prisma.event.findUnique({
      where: { id: editId },
      include: { shows: { orderBy: { startTime: 'asc' } } },
    });
    if (!event) notFound();

    // Az ülésrendet az első előadás székeiből állítjuk vissza (minden előadás ugyanazt kapja)
    let layout: LayoutInitial | null = null;
    const first = event.shows[0];
    const venue = first ? getVenue(first.venue) : undefined;
    if (first && venue) {
      const tickets = await prisma.ticket.findMany({
        where: { showId: first.id },
        select: { section: true, tier: true, price: true, status: true },
      });
      // Kategóriánként az ár: a szabad székek ára az aktuális (a foglaltak a régi árat őrzik)
      const priceOf = new Map<string, number>();
      for (const t of tickets) {
        if (!t.tier) continue;
        if (!priceOf.has(t.tier) || t.status === 'FREE') priceOf.set(t.tier, t.price);
      }
      const categories = [...priceOf.entries()]
        .map(([name, price]) => ({ name, price }))
        .sort((a, b) => b.price - a.price);
      const assignments: Record<string, number> = {};
      for (const zone of venue.zones) {
        const t = tickets.find((x) => x.section === zone.name);
        const idx = categories.findIndex((c) => c.name === t?.tier);
        if (idx >= 0) assignments[zone.id] = idx;
      }
      layout = { venue: venue.key, categories, assignments };
    }

    const bookedCount = await prisma.ticket.count({
      where: { status: 'BOOKED', show: { eventId: event.id } },
    });

    existing = {
      id: event.id,
      title: event.title,
      description: event.description ?? '',
      category: event.category,
      imageUrl: event.imageUrl ?? '',
      shows: event.shows.map((s) => ({
        id: s.id,
        startTime: toInputValue(s.startTime),
        location: s.location,
      })),
      layout,
      hasBookings: bookedCount > 0,
    };
  }

  // SERVER ACTION: létrehozás vagy mentés (szerkesztésnél az eventId mező nem üres)
  async function saveEvent(formData: FormData) {
    'use server';
    // A Server Action közvetlenül is hívható, ezért itt is ellenőrizzük a belépést
    await requireAdmin();

    const eventId = String(formData.get('eventId') ?? '');

    // Hiba esetén visszairányít az űrlapra a hibaüzenettel (szerkesztésnél az eseményhez)
    function fail(message: string): never {
      const idPart = eventId ? `id=${encodeURIComponent(eventId)}&` : '';
      redirect(`/admin/events/new?${idPart}error=${encodeURIComponent(message)}`);
    }

    const title = ((formData.get('title') as string) ?? '').trim();
    const description = ((formData.get('description') as string) ?? '').trim();
    const category = formData.get('category') as string;
    const imageUrl = ((formData.get('imageUrl') as string) ?? '').trim();

    if (!title || !description) fail('Töltsd ki a címet és a leírást.');
    if (!['színház', 'koncert'].includes(category)) fail('Érvénytelen kategória.');

    // A meglévő előadások (szerkesztésnél): azonosító, időpont, terem, foglalt székek száma
    const current = eventId
      ? await prisma.show.findMany({
          where: { eventId },
          select: {
            id: true,
            startTime: true,
            venue: true,
            _count: { select: { tickets: { where: { status: 'BOOKED' } } } },
          },
        })
      : [];
    if (eventId && !(await prisma.event.findUnique({ where: { id: eventId }, select: { id: true } }))) {
      fail('Az esemény nem található.');
    }
    const currentById = new Map(current.map((s) => [s.id, s]));

    // Az előadások: a ShowFields minden sora azonos nevű mezőket küld, sorrendben
    const ids = formData.getAll('showId').map(String);
    const starts = formData.getAll('showStartTime').map(String);
    const locations = formData.getAll('showLocation').map((l) => String(l).trim());

    if (starts.length === 0) fail('Adj meg legalább egy előadást.');
    if (starts.length > MAX_SHOWS) fail(`Legfeljebb ${MAX_SHOWS} előadás tartozhat egy eseményhez.`);

    const shows = starts.map((raw, i) => {
      const n = i + 1;
      const id = ids[i] ?? '';
      const start = fromInputValue(raw);
      const location = locations[i] ?? '';
      const old = id ? currentById.get(id) : undefined;
      if (id && !old) fail(`A(z) ${n}. előadás nem ehhez az eseményhez tartozik.`);
      if (!start) fail(`A(z) ${n}. előadás időpontja érvénytelen.`);
      // Múltbeli időpont csak egy meglévő, változatlan időpontú előadásnál maradhat
      const unchanged = old && old.startTime.getTime() === start.getTime();
      if (!unchanged && start.getTime() <= Date.now()) {
        fail(`A(z) ${n}. előadás időpontja nem lehet a múltban.`);
      }
      if (!location) fail(`A(z) ${n}. előadásnak nincs helyszíne.`);
      return { id, start, location };
    });

    // Ugyanarra az időpontra és helyszínre ne kerüljön kétszer előadás
    const keys = shows.map((s) => `${s.start.getTime()}|${s.location.toLowerCase()}`);
    if (new Set(keys).size !== keys.length) fail('Két előadás azonos időpontra és helyszínre esik.');
    if (new Set(shows.filter((s) => s.id).map((s) => s.id)).size !== shows.filter((s) => s.id).length) {
      fail('Hibás előadás-adat, töltsd újra az oldalt.');
    }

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
    const zoneCategory = new Map<string, Category>();
    for (const zone of venue.zones) {
      const idx = assignments[zone.id];
      if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0 || idx >= categories.length) {
        fail(`A(z) „${zone.name}” szekcióhoz nincs jegykategória rendelve.`);
      }
      zoneCategory.set(zone.id, categories[idx]);
    }

    // Nézőtér-csere csak foglalás nélküli előadásnál lehetséges (a foglalt székek nem tűnhetnek el)
    for (const s of shows) {
      const old = s.id ? currentById.get(s.id) : undefined;
      if (old && old.venue !== venue.key && old._count.tickets > 0) {
        fail('A nézőtér-sablon nem cserélhető, mert van olyan előadás, amelyre már foglaltak jegyet.');
      }
    }

    // Minden egy tranzakcióban: ha bármi hibázik, semmi nem marad félig kész állapotban
    await prisma.$transaction(
      async (tx) => {
        let id = eventId;
        if (id) {
          await tx.event.update({
            where: { id },
            data: { title, description, category, imageUrl: imageUrl || null },
          });
        } else {
          const created = await tx.event.create({
            data: { title, description, category, imageUrl: imageUrl || null },
          });
          id = created.id;
        }

        // 1. Az űrlapról eltávolított előadások: az aktív foglalások lemondott állapotba
        //    kerülnek (az adataik megmaradnak), utána az előadás a székeivel együtt törlődik
        const keptIds = new Set(shows.filter((s) => s.id).map((s) => s.id));
        for (const old of current) {
          if (keptIds.has(old.id)) continue;
          const affected = await tx.booking.findMany({
            where: { status: 'CONFIRMED', tickets: { some: { showId: old.id } } },
            select: { id: true },
          });
          for (const b of affected) await cancelBookingTx(tx, b.id, 'ADMIN');
          await tx.show.delete({ where: { id: old.id } });
        }

        for (const s of shows) {
          const old = s.id ? currentById.get(s.id) : undefined;

          if (old) {
            // 2. Meglévő előadás: időpont és helyszín frissítése
            await tx.show.update({
              where: { id: old.id },
              data: { startTime: s.start, location: s.location, venue: venue.key },
            });

            if (old.venue !== venue.key) {
              // Új nézőtér (csak foglalás nélkül jutunk ide): a székek újragenerálása
              await tx.ticket.deleteMany({ where: { showId: old.id } });
              const tickets = buildTickets(venue, zoneCategory, old.id);
              for (let i = 0; i < tickets.length; i += 500) {
                await tx.ticket.createMany({ data: tickets.slice(i, i + 500) });
              }
            } else {
              // Ugyanaz a nézőtér: csak a szabad székek kategóriája és ára változik,
              // a már megvett jegyek megtartják az árukat
              for (const zone of venue.zones) {
                const cat = zoneCategory.get(zone.id)!;
                await tx.ticket.updateMany({
                  where: { showId: old.id, section: zone.name, status: 'FREE' },
                  data: { tier: cat.name, price: cat.price },
                });
              }
            }
          } else {
            // 3. Új előadás a székeivel
            const show = await tx.show.create({
              data: { eventId: id, startTime: s.start, location: s.location, venue: venue.key },
            });
            const tickets = buildTickets(venue, zoneCategory, show.id);
            for (let i = 0; i < tickets.length; i += 500) {
              await tx.ticket.createMany({ data: tickets.slice(i, i + 500) });
            }
          }
        }
      },
      // Több előadásnál sok szék jön létre, ezért hosszabb időkeretet adunk
      { timeout: 60000 }
    );

    revalidatePath('/');
    revalidatePath('/admin');
    if (eventId) revalidatePath(`/events/${eventId}`);
    redirect('/admin');
  }

  const isEdit = !!existing;
  const input = 'w-full p-2.5 border rounded-lg bg-white text-sm';
  const label = 'block text-xs font-semibold text-gray-700 mb-1';

  return (
    <main className="min-h-screen bg-gray-50 p-8 flex flex-col items-center">
      <div className="w-full max-w-5xl bg-white p-8 rounded-xl shadow-sm border border-gray-100">
        <Link href="/admin" className="text-indigo-600 hover:text-indigo-800 text-sm font-semibold">
          ← Vissza az admin felületre
        </Link>
        <h1 className="text-2xl font-bold mt-3 mb-6 text-indigo-900">
          {isEdit ? 'Esemény szerkesztése' : 'Új esemény létrehozása'}
        </h1>

        {error && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-lg mb-6 text-sm"
          >
            {error}
          </div>
        )}

        {/* A key miatt az űrlap újraindul, ha másik eseményre vált az oldal */}
        <form key={existing?.id ?? 'new'} action={saveEvent} className="space-y-4">
          <input type="hidden" name="eventId" value={existing?.id ?? ''} />

          <div>
            <label htmlFor="title" className={label}>Cím</label>
            <input id="title" name="title" required defaultValue={existing?.title} className={input} />
          </div>
          <div>
            <label htmlFor="description" className={label}>Leírás</label>
            <textarea
              id="description"
              name="description"
              required
              rows={3}
              defaultValue={existing?.description}
              className={input}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="category" className={label}>Kategória</label>
              <select id="category" name="category" defaultValue={existing?.category} className={input}>
                <option value="színház">Színház</option>
                <option value="koncert">Koncert</option>
              </select>
            </div>
            <div>
              <label htmlFor="imageUrl" className={label}>Kép URL (nem kötelező)</label>
              <input id="imageUrl" name="imageUrl" defaultValue={existing?.imageUrl} className={input} />
            </div>
          </div>

          <hr className="border-gray-100" />
          <h2 className="font-bold text-gray-800">Előadások</h2>
          {isEdit && (
            <p className="text-xs text-gray-500 -mt-2">
              Ha eltávolítasz egy előadást, az aktív foglalásai lemondott állapotba kerülnek.
            </p>
          )}

          {/* Dinamikus lista: időpont + helyszín soronként, „+ Előadás hozzáadása” gombbal */}
          <ShowFields initial={existing?.shows} />

          <hr className="border-gray-100" />
          <h2 className="font-bold text-gray-800">Ülésrend és jegyárak</h2>
          <p className="text-xs text-gray-500 -mt-2">
            Az ülésrend és a jegyárak minden előadásra egyformán érvényesek.
            {isEdit &&
              ' Az árváltozás csak a még szabad székekre vonatkozik, a megvett jegyek ára nem változik.'}
            {existing?.hasBookings &&
              ' Mivel már van foglalás, a nézőtér-sablon nem cserélhető.'}
          </p>

          <LayoutEditor initial={existing?.layout ?? undefined} />

          <button
            type="submit"
            className="w-full bg-indigo-600 text-white py-3 rounded-lg font-bold hover:bg-indigo-700 transition"
          >
            {isEdit ? 'Módosítások mentése' : 'Esemény létrehozása'}
          </button>
        </form>
      </div>
    </main>
  );
}