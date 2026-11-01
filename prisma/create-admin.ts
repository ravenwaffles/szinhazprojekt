import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../lib/password'

const prisma = new PrismaClient()

async function main() {
  const username = process.argv[2]
  const password = process.argv[3]

  if (!username || !password || password.length < 8) {
    console.error('Használat: npm run admin:create -- <felhasznalonev> <jelszo (min. 8 karakter)>')
    process.exit(1)
  }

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