import type { Protokoll } from '../basis/grenzen';

// Bilder zu Medienkarten. Der Adapter holt sie: Die Adressen von Emby liegen im Heimnetz, unterwegs erreicht die App sie
// nicht. Weiter geht nur, was wirklich ein Bild ist, damit über eine Adresse in einem Datenpunkt nichts anderes aus dem
// Heimnetz nach draußen kommt.
// 384 KiB sind in base64 512 KiB, so viel lässt das Schema zu
const BYTES_HOECHSTENS = 384 * 1024;
const FRIST_MS = 8000;
const GILT_MS = 60 * 60_000;
const GEMERKT = 12;

// Emby liefert sonst das Original mit mehreren hundert KB
const EMBY = /\/Items\/[^/]+\/Images\/[A-Za-z]+$/;

export function bildadresse(roh: string): URL | undefined {
    const url = URL.canParse(roh) ? new URL(roh) : undefined;
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
        return undefined;
    }
    if (EMBY.test(url.pathname) && !url.searchParams.has('maxWidth')) {
        url.searchParams.set('maxWidth', '480');
        url.searchParams.set('quality', '80');
    }
    return url;
}

export function istBild(b: Buffer): boolean {
    return (
        b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
        b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
        (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP')
    );
}

export class Bildholer {
    // Zuletzt gebrauchte am Ende
    private readonly gemerkt = new Map<string, { bis: number; bild: Promise<string | undefined> }>();

    public constructor(
        private readonly log: Pick<Protokoll, 'debug'>,
        private readonly fristMs = FRIST_MS,
    ) {}

    // In base64; undefined, wenn es keines gibt
    public async hole(roh: string): Promise<string | undefined> {
        const url = bildadresse(roh);
        if (!url) {
            return undefined;
        }
        const da = this.gemerkt.get(url.href);
        this.gemerkt.delete(url.href);
        const eintrag = da && da.bis > Date.now() ? da : { bis: Date.now() + GILT_MS, bild: this.lade(url) };
        this.gemerkt.set(url.href, eintrag);
        for (const alt of [...this.gemerkt.keys()].slice(0, -GEMERKT)) {
            this.gemerkt.delete(alt);
        }
        const bild = await eintrag.bild;
        // Ein Fehlschlag gilt nur für die, die gerade warteten
        if (bild === undefined && this.gemerkt.get(url.href) === eintrag) {
            this.gemerkt.delete(url.href);
        }
        return bild;
    }

    private async lade(url: URL): Promise<string | undefined> {
        try {
            const antwort = await fetch(url, { signal: AbortSignal.timeout(this.fristMs) });
            if (!antwort.ok || !antwort.body) {
                await antwort.body?.cancel();
                throw new Error(`Status ${antwort.status}`);
            }
            const teile: Uint8Array[] = [];
            let bytes = 0;
            for await (const teil of antwort.body as AsyncIterable<Uint8Array>) {
                bytes += teil.length;
                if (bytes > BYTES_HOECHSTENS) {
                    throw new Error('zu groß');
                }
                teile.push(teil);
            }
            const bild = Buffer.concat(teile);
            if (!istBild(bild)) {
                throw new Error('kein JPEG, PNG oder WebP');
            }
            return bild.toString('base64');
        } catch (fehler) {
            // Ohne Pfad: Er kann einen Zugang enthalten
            this.log.debug(`Bild von ${url.host} nicht geladen: ${(fehler as Error).message}`);
            return undefined;
        }
    }
}
