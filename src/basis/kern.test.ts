import { expect } from 'chai';
import net from 'node:net';
import tls from 'node:tls';
import WebSocket from 'ws';
import { Kern, type KernOptionen, type Verbindung } from './kern';
import { neueAdapterId } from './kodierung';
import { erzeugeIdentitaet } from './zertifikat';

const stumm = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined };

interface Gestartet {
    port: number;
    verbunden: Verbindung[];
    beende: () => Promise<void>;
}

async function starte(o: Partial<KernOptionen>): Promise<Gestartet> {
    const verbunden: Verbindung[] = [];
    const kern = new Kern({
        identitaet: erzeugeIdentitaet('myzel-test', neueAdapterId()),
        log: stumm,
        gesperrt: () => false,
        fehlversuch: () => undefined,
        verbunden: v => verbunden.push(v),
        ...o,
    });
    const server = net.createServer(s => kern.nimm(s, { weg: 'lokal', adresse: s.remoteAddress ?? '' }));
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as net.AddressInfo).port;
    return {
        port,
        verbunden,
        beende: async () => {
            await kern.beende();
            server.close();
        },
    };
}

function handschlag(port: number, optionen: tls.ConnectionOptions): Promise<tls.TLSSocket | Error> {
    return new Promise(resolve => {
        const s = tls.connect({ host: '127.0.0.1', port, rejectUnauthorized: false, ...optionen }, () => resolve(s));
        s.once('error', resolve);
    });
}

// Statuscode der Ablehnung oder 'offen'
function oeffne(url: string): Promise<number | 'offen'> {
    return new Promise(resolve => {
        const ws = new WebSocket(url, { rejectUnauthorized: false });
        ws.once('open', () => {
            ws.terminate();
            resolve('offen');
        });
        ws.once('unexpected-response', (_anfrage, antwort) => {
            ws.terminate();
            resolve(antwort.statusCode ?? 0);
        });
        ws.once('error', () => resolve(0));
    });
}

describe('Kern', () => {
    it('spricht ohne Angabe nur TLS 1.3', async () => {
        const k = await starte({});
        try {
            expect(await handschlag(k.port, { maxVersion: 'TLSv1.2' })).to.be.instanceOf(Error);
            const s = (await handschlag(k.port, {})) as tls.TLSSocket;
            expect(s.getProtocol()).to.equal('TLSv1.3');
            s.destroy();
        } finally {
            await k.beende();
        }
    });

    it('bietet für Displays TLS 1.2 nur mit ECDHE-ECDSA, AES-GCM und P-256', async () => {
        const k = await starte({ tls: '1.2' });
        try {
            const s = (await handschlag(k.port, { maxVersion: 'TLSv1.2' })) as tls.TLSSocket;
            expect(s.getProtocol()).to.equal('TLSv1.2');
            expect(s.getCipher().name).to.equal('ECDHE-ECDSA-AES128-GCM-SHA256');
            expect(s.getEphemeralKeyInfo()).to.include({ type: 'ECDH', name: 'prime256v1' });
            s.destroy();
            const cbc = await handschlag(k.port, { maxVersion: 'TLSv1.2', ciphers: 'ECDHE-ECDSA-AES128-SHA256' });
            expect(cbc).to.be.instanceOf(Error);
            expect(await handschlag(k.port, { maxVersion: 'TLSv1.2', ecdhCurve: 'X25519' })).to.be.instanceOf(Error);
        } finally {
            await k.beende();
        }
    });

    it('nimmt WebSockets nur auf dem eingestellten Pfad an', async () => {
        const k = await starte({ tls: '1.2', pfad: '/display' });
        try {
            expect(await oeffne(`wss://127.0.0.1:${k.port}/v1`)).to.equal(404);
            expect(await oeffne(`wss://127.0.0.1:${k.port}/display`)).to.equal('offen');
            expect(k.verbunden).to.have.length(1);
        } finally {
            await k.beende();
        }
    });
});
