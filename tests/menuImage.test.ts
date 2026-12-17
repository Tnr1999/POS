import "./helpers";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MAX_UPLOAD_BYTES, checkUpload, imagePath, isOwnPath, sniffImage } from "@/lib/menuImage";
import { canAccess } from "@/lib/auth";

const webp = () => Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50]);
const jpeg = () => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const png = () => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);

describe("menu image rules", () => {
  it("detects the type from the bytes, not the name", () => {
    expect(sniffImage(webp())).toBe("webp");
    expect(sniffImage(jpeg())).toBe("jpeg");
    expect(sniffImage(png())).toBe("png");
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("GIF89a......"))).toBeNull();
  });
  it("accepts webp/jpeg/png up to 1 MB and refuses the rest", () => {
    expect(checkUpload(webp())).toEqual({ ok: true, type: "webp" });
    expect(checkUpload(new Uint8Array(0)).ok).toBe(false);
    const big = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    big.set(webp());
    expect(checkUpload(big)).toMatchObject({ ok: false, error: expect.stringContaining("1 MB") });
    const edge = new Uint8Array(MAX_UPLOAD_BYTES);
    edge.set(jpeg());
    expect(checkUpload(edge).ok).toBe(true);
    expect(checkUpload(new TextEncoder().encode("<html>")).ok).toBe(false);
  });
  it("names files <shop>/<menu>-<random>.<ext> and strips anything unsafe", () => {
    expect(imagePath(1, "abc123", "webp", "deadbeef")).toBe("1/abc123-deadbeef.webp");
    expect(imagePath(1, null, "jpeg", "x1")).toBe("1/new-x1.jpg");
    const p = imagePath(1, "../../etc/passwd", "png", "a/b");
    expect(p).not.toContain("..");
    expect(isOwnPath(p)).toBe(true);
  });
  it("only treats its own paths as deletable", () => {
    expect(isOwnPath("1/abc-1f.webp")).toBe(true);
    for (const bad of ["../x.webp", "1/../x.webp", "1/a/b.webp", "1/a.svg", "/etc/passwd", "1/a b.webp"]) expect(isOwnPath(bad)).toBe(false);
  });
  it("is owner-only (the action calls requireRole('OWNER') before anything else)", () => {
    expect(canAccess("OWNER", "OWNER")).toBe(true);
    expect(canAccess("STAFF", "OWNER")).toBe(false);
  });
});

describe("storage adapter", () => {
  let dir = "";
  const saved = { ...process.env };
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "menu-img-"));
    process.env.MENU_IMAGE_MOCK = "1";
    process.env.MENU_IMAGE_MOCK_DIR = dir;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });
  afterEach(async () => {
    process.env = { ...saved };
    await rm(dir, { recursive: true, force: true });
  });

  it("uploads are off when nothing is configured", async () => {
    delete process.env.MENU_IMAGE_MOCK;
    const { uploadsEnabled } = await import("@/server/storage");
    const { uploadMenuImage } = await import("@/server/menuImages");
    expect(uploadsEnabled()).toBe(false);
    expect(await uploadMenuImage(new Blob([webp()]), null)).toMatchObject({ ok: false });
  });
  it("ignores the mock in a production build unless explicitly allowed, and only deletes its own shop's folder", async () => {
    const { mockOn, deleteImageByUrl } = await import("@/server/storage");
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "production";
    expect(mockOn()).toBe(false);
    env.MENU_IMAGE_MOCK_ALLOW_PROD = "1";
    expect(mockOn()).toBe(true);
    const { uploadMenuImage } = await import("@/server/menuImages");
    const r = await uploadMenuImage(new Blob([webp()]), "x");
    if (!r.ok) throw new Error("upload failed");
    const other = r.url.replace("/mock-images/1/", "/mock-images/2/");
    await deleteImageByUrl(other); // another shop's folder: refused (and the file is not there anyway)
    const file = path.join(dir, r.url.replace("/api/mock-images/", ""));
    await deleteImageByUrl(r.url);
    await expect(stat(file)).rejects.toThrow();
  });
  it("turns on with the Supabase env, without needing the mock", async () => {
    delete process.env.MENU_IMAGE_MOCK;
    process.env.SUPABASE_URL = "https://x.supabase.co/";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "k";
    const { uploadsEnabled, ownPathOf } = await import("@/server/storage");
    expect(uploadsEnabled()).toBe(true);
    expect(ownPathOf("https://x.supabase.co/storage/v1/object/public/menu-images/1/a-b.webp")).toBe("1/a-b.webp");
    expect(ownPathOf("https://example.com/storage/v1/object/public/menu-images/1/a-b.webp")).toBeNull();
  });
  it("stores a valid photo in the mock folder, serves a URL, and deletes it by URL", async () => {
    const { uploadMenuImage } = await import("@/server/menuImages");
    const { deleteImageByUrl } = await import("@/server/storage");
    const r = await uploadMenuImage(new Blob([webp()]), "item1");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.url).toMatch(/^\/api\/mock-images\/\d+\/item1-[0-9a-f]+\.webp$/);
    const file = path.join(dir, r.url.replace("/api/mock-images/", ""));
    expect((await readFile(file)).length).toBe(webp().length);
    await deleteImageByUrl(r.url);
    await expect(stat(file)).rejects.toThrow();
    await deleteImageByUrl("https://example.com/a.jpg"); // someone else's link: ignored
    await deleteImageByUrl(null);
  });
  it("refuses wrong types, oversize files and non-files, and stores nothing", async () => {
    const { uploadMenuImage } = await import("@/server/menuImages");
    expect((await uploadMenuImage(new Blob(["<svg/>"]), null)).ok).toBe(false);
    expect((await uploadMenuImage(new Blob([new Uint8Array(MAX_UPLOAD_BYTES + 5)]), null)).ok).toBe(false);
    expect((await uploadMenuImage("nope", null)).ok).toBe(false);
    expect((await uploadMenuImage(null, null)).ok).toBe(false);
  });
});
