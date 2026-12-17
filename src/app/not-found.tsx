import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <p className="badge badge-brand self-start">404</p>
      <h1 className="mt-4 text-3xl">ไม่พบหน้านี้</h1>
      <p className="mt-2 text-ink-soft">ลิงก์อาจผิด หรือหน้านี้ถูกลบไปแล้ว</p>
      <Link href="/" className="btn btn-brand btn-lg mt-6 self-start">กลับหน้าหลัก</Link>
    </main>
  );
}
