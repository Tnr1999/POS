import "dotenv/config";
import { randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

/** Sample data so a fresh install can be tried straight away. Safe to re-run: does nothing if a menu exists. */
async function main() {
  if ((await prisma.menuItem.count()) > 0) {
    console.log("Menu already has items - seed skipped.");
    return;
  }

  await prisma.shop.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, name: "ครัวบ้านสวน", serviceBp: 0, receiptFooter: "ขอบคุณที่มาอุดหนุนครับ แวะมาอีกนะ" },
  });

  const menu: Record<string, { name: string; price: number; desc?: string; stock?: number }[]> = {
    "จานเดียว": [
      { name: "ข้าวกะเพราหมูสับไข่ดาว", price: 6000, desc: "เผ็ดกลาง ราดไข่ดาวกรอบ" },
      { name: "ข้าวผัดปู", price: 8000, desc: "เนื้อปูแท้ ไม่ใส่ผงชูรส" },
      { name: "ผัดไทยกุ้งสด", price: 7500 },
      { name: "ข้าวหมูกรอบผัดพริกเกลือ", price: 7000 },
    ],
    "กับข้าว": [
      { name: "ต้มยำกุ้งน้ำข้น", price: 18000, desc: "กุ้งแม่น้ำ 4 ตัว เหมาะแบ่งกัน 2–3 คน" },
      { name: "ปลากะพงทอดน้ำปลา", price: 29000, desc: "ตัวเล็ก ทอดกรอบทั้งตัว", stock: 4 },
      { name: "ยำวุ้นเส้นทะเล", price: 12000 },
      { name: "ไข่เจียวหมูสับ", price: 5000 },
    ],
    "เครื่องดื่ม": [
      { name: "ชาเย็น", price: 4500 },
      { name: "มะนาวโซดา", price: 4000 },
      { name: "น้ำเปล่า", price: 1500 },
      { name: "กาแฟเย็น", price: 5500 },
    ],
    "ของหวาน": [
      { name: "ข้าวเหนียวมะม่วง", price: 9000, desc: "มะม่วงน้ำดอกไม้ ตามฤดูกาล", stock: 6 },
      { name: "บัวลอยไข่หวาน", price: 6000 },
    ],
  };

  let catSort = 0;
  let itemSort = 0;
  for (const [catName, items] of Object.entries(menu)) {
    const cat = await prisma.category.create({ data: { name: catName, sort: catSort++, station: catName === "เครื่องดื่ม" ? "BAR" : "KITCHEN" } });
    for (const it of items) {
      const created = await prisma.menuItem.create({
        data: {
          name: it.name, price: it.price, description: it.desc ?? null, categoryId: cat.id, sort: itemSort++,
          trackStock: it.stock !== undefined, stock: it.stock ?? 0,
        },
      });
      if (it.stock !== undefined) {
        await prisma.stockMovement.create({ data: { menuItemId: created.id, reason: "ADJUST", delta: it.stock, balance: it.stock, note: "สต็อกเริ่มต้น" } });
      }
    }
  }

  for (let n = 1; n <= 6; n++) {
    await prisma.table.create({ data: { name: `โต๊ะ ${n}`, sort: n, token: randomBytes(12).toString("base64url") } });
  }
  console.log("Seeded sample menu and 6 tables.");
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
