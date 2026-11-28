import { redirect } from 'next/navigation';

// The platform is internal: accounts are created by an administrator (Quản trị > Tài khoản), never self-registered.
// The old address lands on the sign-in page.
export default function RegisterPage(): never {
  redirect('/login');
}
