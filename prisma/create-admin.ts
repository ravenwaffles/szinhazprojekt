import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../lib/password'

const prisma = new PrismaClient()

// Admin felhasználó létrehozása vagy jelszavának megváltoztatása.
// Futtatás: npm run admin:create -- <felhasználónév> <jelszó (min. 8 karakter)>
// Szándékosan parancssori script és nem regisztrációs oldal: így admint csak az hozhat létre,
// aki hozzáfér a szerverhez, kívülről senki.
async function main() {
  const username = process.argv[2]
  const password = process.argv[3]

  // Hiányzó adat vagy túl rövid jelszó esetén kiírja a használatot, és leáll
  if (!username || !password || password.length < 8) {
    console.error('Használat: npm run admin:create -- <felhasznalonev> <jelszo (min. 8 karakter)>')
    process.exit(1)
  }

  // Upsert: ha a felhasználónév már létezik, a jelszavát frissíti, egyébként újat hoz létre.
  // A jelszót nem szövegként, hanem titkosítva (hash) mentjük.
  await prisma.adminUser.upsert({
    where: { username },
    update: { passwordHash: hashPassword(password) },
    create: { username, passwordHash: hashPassword(password) },
  })

  console.log(`Admin felhasználó létrehozva/frissítve: ${username}`)
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e)
    await prisma.$disconnect()
    process.exit(1)
  })