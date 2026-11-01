import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { prisma } from '@/lib/prisma';

const COOKIE = 'admin_session';
const MAX_AGE = 60 * 60 * 8; // 8 óra

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) {
    throw new Error('A SESSION_SECRET hiányzik vagy túl rövid a .env fájlban');
  }
  return s;
}

function sign(payload: string) {
  return createHmac('sha256', secret()).update(payload).digest('hex');
}

export async function createSession(userId: string) {
  const expires = Date.now() + MAX_AGE * 1000;
  const payload = `${userId}.${expires}`;
  const store = await cookies();
  store.set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  const store = await cookies();
  store.delete(COOKIE);
}

export async function getAdmin() {
  const store = await cookies();
  const value = store.get(COOKIE)?.value;
  if (!value) return null;

  const parts = value.split('.');
  if (parts.length !== 3) return null;
  const [userId, expires, sig] = parts;

  const a = Buffer.from(sig);
  const b = Buffer.from(sign(`${userId}.${expires}`));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (Number(expires) < Date.now()) return null;

  return prisma.adminUser.findUnique({ where: { id: userId } });
}

// Ezt hívjuk meg minden védett oldalon és Server Actionben
export async function requireAdmin() {
  const admin = await getAdmin();
  if (!admin) redirect('/admin/login');
  return admin;
}