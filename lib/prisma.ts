import { PrismaClient } from '@prisma/client'

// Egyetlen közös adatbázis-kapcsolat az egész alkalmazásnak.
// Fejlesztés közben a Next.js gyakran újratölti a kódot hot reloaddal, és minden betöltéskor
// új PrismaClient jönne létre, ami sok felesleges kapcsolatot nyitna.
// Ezért a globális objektumban tárolja, és újrahasználja.

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const prisma = globalForPrisma.prisma ?? new PrismaClient()

// Csak fejlesztés közben van globális mentés
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma