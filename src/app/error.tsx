"use client";

import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <p className="badge badge-brand self-start">ขัดข้อง</p>
      <h1 className="mt-4 text-3xl">มีบางอย่างผิดพลาด</h1>
      <p className="mt-2 text-ink-soft">ข้อมูลที่บันทึกไปแล้วไม่หาย ลองอีกครั้ง ถ้ายังไม่หายให้เช็กอินเทอร์เน็ตของร้าน</p>
      <button className="btn btn-brand btn-lg mt-6 self-start" onClick={reset}>ลองอีกครั้ง</button>
    </main>
  );
}
