import { PrismaClient } from '@prisma/client'

// Egyetlen közös adatbázis-kapcsolat az egész alkalmazásnak.
// Fejlesztés közben a Next.js gyakran újratölti a kódot (hot reload), és minden betöltéskor
// új PrismaClient jönne létre, ami sok felesleges adatbázis-kapcsolatot nyitna.
// Ezért a globális objektumban tároljuk, és újrahasználjuk.
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const prisma = globalForPrisma.prisma ?? new PrismaClient()

// Csak fejlesztés közben mentjük el globálisan (élesben nem kell)
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma