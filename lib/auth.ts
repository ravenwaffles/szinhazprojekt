import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { prisma } from '@/lib/prisma';

// Admin hitelesítés, aláírt cookie.
// A cookie tartalma: <felhasználó azonosítója>.<lejárat>.<aláírás>.

const COOKIE = 'admin_session';
const MAX_AGE = 60 * 60 * 8; // a munkamenet 8 óráig érvényes, ez bármikor módosítható

// A titkos kulcs a .env fájlból jön (SESSION_SECRET). Nélküle nem lehet aláírni a cookiet.
function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) {
    throw new Error('A SESSION_SECRET hiányzik vagy túl rövid a .env fájlban');
  }
  return s;
}

// Aláírás készítése. A titkos kulcs nélkül nem lehet hamisítani.
// Ha valaki megváltoztatja a cookie tartalmát, az aláírás nem fog egyezni.
function sign(payload: string) {
  return createHmac('sha256', secret()).update(payload).digest('hex');
}

// Munkamenet létrehozása belépéskor: aláírt cookie beállítása.
export async function createSession(userId: string) {
  const expires = Date.now() + MAX_AGE * 1000;
  const payload = `${userId}.${expires}`;
  const store = await cookies();
  store.set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true, // JavaScript nem éri el a cookiet.
    sameSite: 'lax', // más oldalról indított kérésekkel nem küldi el.
    secure: process.env.NODE_ENV === 'production', // éles környezetben csak titkosított kapcsolaton.
    path: '/',
    maxAge: MAX_AGE,
  });
}

// Munkamenet megszüntetése és cookie törlése kilépéskor.
export async function destroySession() {
  const store = await cookies();
  store.delete(COOKIE);
}

// Visszaadja a belépett admint, vagy null-t, ha nincs érvényes munkamenet.
export async function getAdmin() {
  const store = await cookies();
  const value = store.get(COOKIE)?.value;
  if (!value) return null;

  // A cookie három részből áll: azonosító (userId), lejárat (expires), aláírás (sig)
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  const [userId, expires, sig] = parts;

  // Az aláírás ellenőrzése. Újraszámolja, és összeveti a cookieban lévővel.
  // A timingSafeEqual állandó idő alatt hasonlít, hogy az időzítésből ne lehessen következtetni.
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(`${userId}.${expires}`));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  // Lejárt munkamenet kiszűrése.
  if (Number(expires) < Date.now()) return null;

  // A felhasználónak az adatbázisban is léteznie kell (pl. törölt admin nem léphet be).
  return prisma.adminUser.findUnique({ where: { id: userId } });
}

// Ezt hívjuk meg minden védett oldalon és minden admin Szerver functionben.
// Hitelesítés, hogy az admin biztosan be van-e jelentkezve. Bejelentkezés nélkül a belépési oldalra irányít.
export async function requireAdmin() {
  const admin = await getAdmin();
  if (!admin) redirect('/admin/login');
  return admin;
}