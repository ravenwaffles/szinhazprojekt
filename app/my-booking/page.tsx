import Link from 'next/link';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';

// Foglalás megkeresése a látogatónak (/my-booking).
// Fiók nélkül működik: a foglalási azonosító és a foglaláskor megadott e-mail cím együtt azonosít.
export default async function MyBookingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; cancelled?: string }>;
}) {
  // Az ?error=1 sikertelen keresést, a ?cancelled=1 sikeres lemondást jelez
  const { error, cancelled } = await searchParams;

  // SERVER ACTION: a foglalás megkeresése
  async function findBooking(formData: FormData) {
    'use server';

    // Az azonosítót kisbetűssé alakítjuk és a "#" jelet levesszük, így a látogató úgy is megadhatja,
    // ahogy a visszaigazoláson látta (#3F9A12BC)
    const code = ((formData.get('code') as string) ?? '')
      .replace('#', '')
      .trim()
      .toLowerCase();
    const email = ((formData.get('email') as string) ?? '').trim().toLowerCase();

    // Legalább 8 karakter kell, hogy egy rövid részlet ne egyezzen sok foglalással
    if (code.length < 8 || !email) redirect('/my-booking?error=1');

    // A látogatónak mutatott azonosító a belső azonosító eleje, ezért "kezdődik vele" alapon keresünk
    const candidates = await prisma.booking.findMany({
      where: { id: { startsWith: code } },
      take: 5,
    });
    // Az e-mail címnek is egyeznie kell (kis- és nagybetű nem számít)
    const match = candidates.find((b) => b.email.toLowerCase() === email);

    // Ugyanazt a hibát adjuk rossz azonosítóra és rossz e-mailre is,
    // így nem lehet kitalálni, hogy melyik foglalás létezik.
    if (!match) redirect('/my-booking?error=1');
    redirect(`/bookings/${match.id}`);
  }

  // Közös stílusok az űrlapmezőkhöz
  const input = 'w-full p-2.5 border rounded-lg bg-white text-sm';
  const label = 'block text-xs font-semibold text-gray-700 mb-1';

  return (
    <main className="min-h-screen bg-gray-50 p-8 flex flex-col items-center">
      <div className="w-full max-w-md bg-white p-8 rounded-xl shadow-sm border border-gray-100">
        <Link href="/" className="text-indigo-600 hover:text-indigo-800 text-sm font-semibold">
          ← Vissza a főoldalra
        </Link>
        <h1 className="text-2xl font-bold mt-3 mb-1 text-indigo-900">Foglalásom megtekintése</h1>
        <p className="text-sm text-gray-500 mb-6">
          Add meg a foglalási azonosítót és a foglaláskor használt e-mail címet.
        </p>

        {/* Sikerüzenet lemondás után */}
        {cancelled && (
          <div
            role="status"
            className="bg-green-50 border border-green-200 text-green-700 p-3 rounded-lg mb-4 text-sm"
          >
            A foglalást lemondtuk, a székek újra szabadok.
          </div>
        )}
        {/* Hibaüzenet sikertelen keresés után */}
        {error && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-lg mb-4 text-sm"
          >
            Nem találtunk foglalást ezekkel az adatokkal. Ellenőrizd az azonosítót és az e-mail címet.
          </div>
        )}

        <form action={findBooking} className="space-y-4">
          <div>
            <label htmlFor="code" className={label}>Foglalási azonosító</label>
            <input
              id="code"
              name="code"
              required
              placeholder="pl. 3F9A12BC"
              className={`${input} font-mono uppercase`}
            />
          </div>
          <div>
            <label htmlFor="email" className={label}>E-mail cím</label>
            <input id="email" type="email" name="email" required className={input} />
          </div>
          <button
            type="submit"
            className="w-full bg-indigo-600 text-white py-3 rounded-lg font-bold hover:bg-indigo-700 transition"
          >
            Foglalás megkeresése
          </button>
        </form>
      </div>
    </main>
  );
}