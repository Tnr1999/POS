import type { Metadata } from "next";
import { BluetoothPrint } from "./BluetoothPrint";
import { PrintTest } from "./PrintTest";

export const metadata: Metadata = { title: "ลองพิมพ์", robots: { index: false } };

export default function Page() {
  return <><PrintTest /><BluetoothPrint /></>;
}
