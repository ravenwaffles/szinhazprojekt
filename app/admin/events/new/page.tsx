import Link from 'next/link';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';

// Új esemény létrehozása (/admin/events/new): az esemény, az első előadás és az ülésrend egyszerre jön létre.
export default async function NewEventPage() {
  // Védelem: belépés nélkül a belépési oldalra irányít
  await requireAdmin();

  // SERVER ACTION: az esemény, az előadás és a székek létrehozása
  async function createEvent(formData: FormData) {
    'use server';
    // A műveletet külön is védeni kell, mert a Server Action közvetlenül is hívható
    await requireAdmin();

    const title = (formData.get('title') as string)?.trim();
    const description = (formData.get('description') as string)?.trim();
    const category = formData.get('category') as string;
    const imageUrl = (formData.get('imageUrl') as string)?.trim();
    const location = (formData.get('location') as string)?.trim();
    const startTime = formData.get('startTime') as string;
    const rows = Number(formData.get('rows'));
    const seatsPerRow = Number(formData.get('seatsPerRow'));
    const price = Number(formData.get('price'));

    // Szerveroldali ellenőrzés: az űrlap korlátait a szerver is érvényesíti,
    // mert a böngészőben megadott korlátok megkerülhetők.
    if (!title || !description || !location || !startTime) return;
    if (!['színház', 'koncert'].includes(category)) return;
    // Legfeljebb 20 sor és soronként legfeljebb 30 szék
    if (!(rows >= 1 && rows <= 20) || !(seatsPerRow >= 1 && seatsPerRow <= 30)) return;
    if (!(price >= 0)) return;

    // Az ülésrend generálása: a sorok betűjelet kapnak (A, B, C...), a székek számot (1, 2, 3...).
    // Egy szék egy jegy-rekord, a székjel pl. "B12" (B sor, 12. szék).
    const rowLetters = 'ABCDEFGHIJKLMNOPQRST'.slice(0, rows).split('');
    const tickets = rowLetters.flatMap((letter) =>
      Array.from({ length: seatsPerRow }, (_, i) => ({
        seatNumber: `${letter}${i + 1}`,
        price,
        status: 'FREE',
      }))
    );

    // Egyetlen beágyazott létrehozás: az esemény, az előadása és a székek együtt jönnek létre,
    // ha valami hibázik, egyik sem marad vissza félig kész állapotban.
    await prisma.event.create({
      data: {
        title,
        description,
        category,
        imageUrl: imageUrl || null,
        shows: {
          create: {
            startTime: new Date(startTime),
            location,
            tickets: { create: tickets },
          },
        },
      },
    });

    // Frissíti a főoldalt és az admin oldalt, hogy az új esemény azonnal látsszon
    revalidatePath('/');
    revalidatePath('/admin');
    redirect('/admin');
  }

  // Közös stílusok az űrlapmezőkhöz
  const input = 'w-full p-2.5 border rounded-lg bg-white text-sm';
  const label = 'block text-xs font-semibold text-gray-700 mb-1';

  return (
    <main className="min-h-screen bg-gray-50 p-8 flex flex-col items-center">
      <div className="w-full max-w-2xl bg-white p-8 rounded-xl shadow-sm border border-gray-100">
        <Link href="/admin" className="text-indigo-600 hover:text-indigo-800 text-sm font-semibold">
          ← Vissza az admin felületre
        </Link>
        <h1 className="text-2xl font-bold mt-3 mb-6 text-indigo-900">Új esemény létrehozása</h1>

        <form action={createEvent} className="space-y-4">
          <div>
            <label className={label}>Cím</label>
            <input name="title" required className={input} />
          </div>
          <div>
            <label className={label}>Leírás</label>
            <textarea name="description" required rows={3} className={input} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={label}>Kategória</label>
              <select name="category" className={input}>
                <option value="színház">Színház</option>
                <option value="koncert">Koncert</option>
              </select>
            </div>
            <div>
              <label className={label}>Kép URL (nem kötelező)</label>
              <input name="imageUrl" className={input} />
            </div>
          </div>

          <hr className="border-gray-100" />
          <h2 className="font-bold text-gray-800">Első előadás</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={label}>Időpont</label>
              <input type="datetime-local" name="startTime" required className={input} />
            </div>
            <div>
              <label className={label}>Helyszín</label>
              <input name="location" required placeholder="Nagyszínpad" className={input} />
            </div>
            <div>
              <label className={label}>Sorok száma (1-20)</label>
              <input type="number" name="rows" min={1} max={20} defaultValue={5} required className={input} />
            </div>
            <div>
              <label className={label}>Székek soronként (1-30)</label>
              <input type="number" name="seatsPerRow" min={1} max={30} defaultValue={8} required className={input} />
            </div>
            <div>
              <label className={label}>Jegyár (Ft)</label>
              <input type="number" name="price" min={0} defaultValue={4500} required className={input} />
            </div>
          </div>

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