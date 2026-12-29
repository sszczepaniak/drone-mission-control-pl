import fs from 'node:fs/promises';
import path from 'node:path';
import { cellToBoundary, cellToLatLng } from 'h3-js';

const OUT_PATH = path.join(process.cwd(), 'public', 'data', 'gpsjam-poland.json');

function scoreToLevel(score) {
  if (score > 10) return 'HIGH';
  if (score > 2) return 'MEDIUM';
  return 'LOW';
}

// Slightly expanded Poland bbox so border H3 gridDisk(..., 1) neighbors are included.
function isInPolandBbox(lat, lng) {
  return lat >= 48.2 && lat <= 55.6 && lng >= 13.2 && lng <= 25.0;
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const manifestRes = await fetch('https://gpsjam.org/data/manifest.csv', {
      signal: controller.signal,
    });
    if (!manifestRes.ok) {
      throw new Error(`Manifest HTTP ${manifestRes.status}`);
    }
    const manifestText = await manifestRes.text();
    const dates = manifestText
      .split(/\r?\n/)
      .map((l) => l.trim().split(',')[0])
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
    const latestDate = dates[dates.length - 1];
    if (!latestDate) {
      throw new Error('No dates found in gpsjam manifest.csv');
    }

    const csvRes = await fetch(`https://gpsjam.org/data/${latestDate}-h3_4.csv`, {
      signal: controller.signal,
    });
    if (!csvRes.ok) {
      throw new Error(`CSV HTTP ${csvRes.status}`);
    }
    const csvText = await csvRes.text();

    const lines = csvText.split(/\r?\n/);
    const header = (lines[0] ?? '').toLowerCase();
    const polandCells = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const parts = line.split(',');
      const hex = parts[0];
      if (!hex || hex.length < 10) continue;

      // Support both (hex,count_good_aircraft,count_bad_aircraft) and (hex,total,bad)
      const col1 = Number(parts[1]);
      const col2 = Number(parts[2]);
      if (!Number.isFinite(col1) || !Number.isFinite(col2)) continue;

      const bad = col2;
      const total = header.includes('good') ? col1 + col2 : Math.max(col1, col2);
      if (total <= 0) continue;

      try {
        const [cLat, cLng] = cellToLatLng(hex);
        if (!isInPolandBbox(cLat, cLng)) continue;
        const score = Number(((100 * Math.max(0, bad - 1)) / total).toFixed(1));
        const level = scoreToLevel(score);
        const boundary = cellToBoundary(hex);
        polandCells.push({
          h3: hex,
          total,
          bad,
          score,
          level,
          center: { lat: Number(cLat.toFixed(5)), lng: Number(cLng.toFixed(5)) },
          boundary: boundary.map(([bLat, bLng]) => [
            Number(bLat.toFixed(4)),
            Number(bLng.toFixed(4)),
          ]),
        });
      } catch {
        // Ignore invalid hex rows
      }
    }

    const payload = {
      datasetDate: latestDate,
      generatedAt: new Date().toISOString(),
      polandCells,
    };

    await fs.mkdir(path.dirname(OUT_PATH), { recursive: true });
    await fs.writeFile(OUT_PATH, JSON.stringify(payload), 'utf-8');
    console.log(
      `[fetch-gpsjam] Saved ${polandCells.length} Poland H3 cells (dataset ${latestDate}) -> ${OUT_PATH}`
    );
  } catch (err) {
    const hasExisting = await fileExists(OUT_PATH);
    console.warn(`[fetch-gpsjam] Warning: ${err instanceof Error ? err.message : String(err)}`);
    if (hasExisting) {
      console.warn('[fetch-gpsjam] Preserving existing public/data/gpsjam-poland.json');
      process.exit(0);
    }
    await fs.mkdir(path.dirname(OUT_PATH), { recursive: true });
    await fs.writeFile(
      OUT_PATH,
      JSON.stringify({
        datasetDate: '',
        generatedAt: new Date().toISOString(),
        polandCells: [],
        error: 'Nie udało się pobrać danych GPSJam.org podczas budowania.',
      }),
      'utf-8'
    );
    console.warn('[fetch-gpsjam] Wrote empty snapshot (client will fall back gracefully).');
  } finally {
    clearTimeout(timeout);
  }
}

main();
