import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { prisma } from '@/lib/prisma';

// Az admin hitelesítés: aláírt munkamenet-süti.
// A süti tartalma: <felhasználó azonosítója>.<lejárat>.<aláírás>

const COOKIE = 'admin_session';
const MAX_AGE = 60 * 60 * 8; // a munkamenet 8 óráig érvényes

// A titkos kulcs a .env fájlból jön (SESSION_SECRET). Nélküle nem lehet aláírni a sütit.
function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) {
    throw new Error('A SESSION_SECRET hiányzik vagy túl rövid a .env fájlban');
  }
  return s;
}

// Aláírás készítése (HMAC): a titkos kulcs nélkül nem lehet hamisítani.
// Ha valaki megváltoztatja a süti tartalmát, az aláírás nem fog egyezni.
function sign(payload: string) {
  return createHmac('sha256', secret()).update(payload).digest('hex');
}

// Munkamenet létrehozása belépéskor: aláírt süti beállítása
export async function createSession(userId: string) {
  const expires = Date.now() + MAX_AGE * 1000;
  const payload = `${userId}.${expires}`;
  const store = await cookies();
  store.set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true, // JavaScript nem éri el a sütit (védelem a script-alapú lopás ellen)
    sameSite: 'lax', // más oldalról indított kérésekkel nem küldődik el (védelem a CSRF ellen)
    secure: process.env.NODE_ENV === 'production', // éles környezetben csak titkosított kapcsolaton
    path: '/',
    maxAge: MAX_AGE,
  });
}

// Munkamenet megszüntetése kilépéskor
export async function destroySession() {
  const store = await cookies();
  store.delete(COOKIE);
}

// Visszaadja a belépett admint, vagy null-t, ha nincs érvényes munkamenet.
export async function getAdmin() {
  const store = await cookies();
  const value = store.get(COOKIE)?.value;
  if (!value) return null;

  // A süti három részből áll: azonosító, lejárat, aláírás
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  const [userId, expires, sig] = parts;

  // Az aláírás ellenőrzése: újraszámoljuk, és összevetjük a sütiben lévővel.
  // A timingSafeEqual állandó idő alatt hasonlít, hogy az időzítésből ne lehessen következtetni.
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(`${userId}.${expires}`));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  // Lejárt munkamenet nem érvényes
  if (Number(expires) < Date.now()) return null;

  // A felhasználónak az adatbázisban is léteznie kell (pl. törölt admin nem léphet be)
  return prisma.adminUser.findUnique({ where: { id: userId } });
}

// Ezt hívjuk meg minden védett oldalon és minden admin Server Actionben.
// Belépés nélkül a belépési oldalra irányít.
export async function requireAdmin() {
  const admin = await getAdmin();
  if (!admin) redirect('/admin/login');
  return admin;
}