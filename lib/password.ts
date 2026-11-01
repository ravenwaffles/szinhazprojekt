import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

// Jelszókezelés: a jelszót soha nem tároljuk szövegként, csak egy visszafordíthatatlan "lenyomatot" (hash).

// Jelszó titkosítása mentés előtt.
export function hashPassword(password: string) {
  // Véletlen "só": így két egyforma jelszóból is különböző hash lesz,
  // és az előre kiszámolt jelszótáblák (rainbow table) nem használhatók.
  const salt = randomBytes(16).toString('hex');
  // A scrypt szándékosan lassú és memóriaigényes, ami megnehezíti a találgatásos támadást.
  const hash = scryptSync(password, salt, 64).toString('hex');
  // Az adatbázisban "só:hash" formában tároljuk
  return `${salt}:${hash}`;
}

// Belépéskor: a megadott jelszót ugyanazzal a sóval újra hash-eljük, és összevetjük a tároltal.
export function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const test = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  // Állandó idejű összehasonlítás, hogy az időzítésből ne lehessen következtetni a jelszóra
  return test.length === expected.length && timingSafeEqual(test, expected);
}