import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

// Jelszókezelés. A jelszót soha nem tárolja szövegként, csak egy visszafordíthatatlan hashként.

// Jelszó titkosítása mentés előtt.
export function hashPassword(password: string) {

  // Véletlen "salt". Emiatt két egyforma jelszóból is különböző hash lesz,
  // és az előre kiszámolt jelszótáblák nem használhatók a jelszavak feltörésére.
  const salt = randomBytes(16).toString('hex');

  // A scrypt szándékosan lassú és memóriaigényes, ami megnehezíti a találgatást.
  const hash = scryptSync(password, salt, 64).toString('hex');

  // Az adatbázisban "salt:hash" formában tároljuk.
  return `${salt}:${hash}`;
}

// Belépéskor a megadott jelszót ugyanazzal a salttal újra hasheljük, és összevetjük a tárolttal.
export function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const test = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  
  // Állandó idejű összehasonlítás, hogy az időzítésből ne lehessen következtetni a jelszóra
  return test.length === expected.length && timingSafeEqual(test, expected);
}