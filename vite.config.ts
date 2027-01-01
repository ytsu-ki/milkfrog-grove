import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const PACK_MIME_BY_EXT: Readonly<Record<string, string>> = {
  '.png': 'image/png',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.ttf': 'font/ttf',
};

function collectFilesRecursive(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFilesRecursive(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Build-only plugin that packs all small static assets in `dist/assets/`
 * (images, CSV maps, manifest, pixel font — excluding streaming audio & woff2)
 * into ONE single binary file `dist/assets/game-pack.bin` so remote mobile
 * visitors over high-latency tunnels load the entire game in 1 HTTP request
 * instead of 330+ sequential round-trips. Zero edits to `public/assets/`.
 */
function singleRequestAssetPackPlugin(): Plugin {
  return {
    name: 'single-request-asset-pack',
    apply: 'build',
    closeBundle() {
      const distAssetsDir = path.resolve(process.cwd(), 'dist', 'assets');
      if (!fs.existsSync(distAssetsDir)) {
        return;
      }

      const allFiles = collectFilesRecursive(distAssetsDir).sort();
      const entries: Record<
        string,
        { offset: number; length: number; mime: string }
      > = {};
      const chunks: Buffer[] = [];
      let offset = 0;

      for (const fullPath of allFiles) {
        const relFromDistAssets = path
          .relative(distAssetsDir, fullPath)
          .split(path.sep)
          .join('/');

        // Skip audio (streams on demand), large background CJK font, Vite JS/CSS, and existing pack
        if (
          relFromDistAssets.startsWith('audio/') ||
          relFromDistAssets.endsWith('.woff2') ||
          relFromDistAssets.endsWith('.js') ||
          relFromDistAssets.endsWith('.css') ||
          relFromDistAssets === 'game-pack.bin'
        ) {
          continue;
        }

        const ext = path.extname(fullPath).toLowerCase();
        const mime = PACK_MIME_BY_EXT[ext];
        if (!mime) {
          continue;
        }

        const data = fs.readFileSync(fullPath);
        const assetKey = `/assets/${relFromDistAssets}`;
        entries[assetKey] = { offset, length: data.length, mime };
        chunks.push(data);
        offset += data.length;
      }

      const headerBuf = Buffer.from(JSON.stringify({ entries }), 'utf8');
      const lenBuf = Buffer.alloc(4);
      lenBuf.writeUInt32LE(headerBuf.length, 0);

      const packPath = path.join(distAssetsDir, 'game-pack.bin');
      fs.writeFileSync(packPath, Buffer.concat([lenBuf, headerBuf, ...chunks]));
    },
  };
}

export default defineConfig({
  plugins: [singleRequestAssetPackPlugin()],
  server: {
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    port: 4173,
    allowedHosts: true,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
