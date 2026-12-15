import { resetUserPassword } from './auth.js';

const [identifier, newPassword] = process.argv.slice(2);
if (!identifier || !newPassword) {
  console.error('Pemakaian: npm run reset-password -- <username|email> <password-baru>');
  process.exit(1);
}

const result = resetUserPassword(identifier, newPassword);
if (!result.ok) {
  console.error(result.error);
  process.exit(1);
}
console.log(`Password akun "${result.user.username}" berhasil diganti. Semua sesi login akun ini dicabut.`);
