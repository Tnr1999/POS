import type { Metadata } from "next";
import { BluetoothPrint } from "./BluetoothPrint";
import { PrintTest } from "./PrintTest";
import { StatusProbe } from "./StatusProbe";

export const metadata: Metadata = { title: "ลองพิมพ์", robots: { index: false } };

export default function Page() {
  return <><PrintTest /><BluetoothPrint /><StatusProbe /></>;
}
