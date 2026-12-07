import { redirect } from 'next/navigation';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { verifyPassword } from '@/lib/password';
import { createSession, getAdmin } from '@/lib/auth';

// Admin belépési oldal (/admin/login).
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {

  // Aki már be van lépve, az nem kapja meg újra a belépési oldalt, hanem bekerül az admin oldalra.
  if (await getAdmin()) redirect('/admin');
  // Az "?error=1" jelzi, hogy az előző belépési kísérlet sikertelen volt.
  const { error } = await searchParams;

  // Szerver function. Belépés ellenőrzése.
  async function login(formData: FormData) {
    'use server';

    const username = (formData.get('username') as string)?.trim();
    const password = formData.get('password') as string;

    if (!username || !password) redirect('/admin/login?error=1');

    const user = await prisma.adminUser.findUnique({ where: { username } });
    
    // Szándékosan összevont hibaüzenet felhasználónév + jelszó egyben,
    // így a hibaüzenetből nem lehet kitalálni, hogy milyen felhasználónevek léteznek.
    if (!user || !verifyPassword(password, user.passwordHash)) {
      redirect('/admin/login?error=1');
    }

    // Sikeres belépésnél aláírt cookie létrehozása, majd továbbítás az admin felületre.
    await createSession(user.id);
    redirect('/admin');
  }

  return (
    <main className="min-h-screen bg-gray-50 p-8 flex flex-col items-center justify-center">
      <div className="w-full max-w-sm bg-white p-8 rounded-xl shadow-sm border border-gray-100">
        <h1 className="text-2xl font-bold text-indigo-900 mb-1">Admin belépés</h1>
        <p className="text-sm text-gray-500 mb-6">Csak szervezők számára.</p>

        {/* Hibaüzenet sikertelen belépés után (a role="alert" miatt a képernyőolvasó is felolvassa) */}
        {error && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-lg mb-4 text-sm"
          >
            Hibás felhasználónév vagy jelszó.
          </div>
        )}

        <form action={login} className="space-y-4">
          <div>
            <label htmlFor="username" className="block text-xs font-semibold text-gray-700 mb-1">
              Felhasználónév
            </label>
            <input
              id="username"
              name="username"
              required
              autoComplete="username"
              className="w-full p-2.5 border rounded-lg bg-white text-sm"
            />
          </div>
          <div>
            <label htmlFor="password" className="block text-xs font-semibold text-gray-700 mb-1">
              Jelszó
            </label>
            <input
              id="password"
              type="password"
              name="password"
              required
              autoComplete="current-password"
              className="w-full p-2.5 border rounded-lg bg-white text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full bg-indigo-600 text-white py-3 rounded-lg font-bold hover:bg-indigo-700 transition"
          >
            Belépés
          </button>
        </form>

        <Link href="/" className="block text-center text-sm text-indigo-600 hover:underline mt-6">
          ← Vissza a főoldalra
        </Link>
      </div>
    </main>
  );
}