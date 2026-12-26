import { resolve } from "node:path";
import sharp from "sharp";

const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="30" fill="#14171f"/><rect x="24" y="70" width="80" height="26" rx="5" fill="#ffe45c"/><path d="M36 60l19 20 38-46" fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export async function drawIcons(folder) {
  await Promise.all([16, 32, 48, 128].map((size) => sharp(Buffer.from(ICON), { density: 300 }).resize(size, size).png().toFile(resolve(folder, `${size}.png`))));
}
