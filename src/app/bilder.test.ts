import { expect } from 'chai';
import { once } from 'node:events';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Bildholer, bildadresse, istBild } from './bilder';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 7)]);

describe('Bilder zu Medien', () => {
    let server: Server;
    let basis: string;
    let anfragen: string[];
    const log: string[] = [];
    const holer = (ms?: number): Bildholer => new Bildholer({ debug: t => log.push(t) }, ms);

    beforeEach(async () => {
        anfragen = [];
        server = createServer((frage, antwort) => {
            anfragen.push(frage.url!);
            if (frage.url === '/text') {
                antwort.end('<html>Geheim</html>');
            } else if (frage.url === '/gross') {
                antwort.end(Buffer.concat([JPEG, Buffer.alloc(400 * 1024)]));
            } else if (frage.url === '/fehlt') {
                antwort.writeHead(404).end(JPEG);
            } else if (frage.url !== '/haengt') {
                antwort.end(JPEG);
            }
        }).listen(0, '127.0.0.1');
        await once(server, 'listening');
        basis = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    afterEach(() => {
        server.closeAllConnections();
        server.close();
    });

    it('lädt ein Bild einmal, auch bei gleichzeitigen Fragen', async () => {
        const h = holer();
        const [a, b] = await Promise.all([h.hole(`${basis}/a`), h.hole(`${basis}/a`)]);
        expect(a).to.equal(JPEG.toString('base64')).and.to.equal(b);
        await h.hole(`${basis}/a`);
        expect(anfragen).to.deep.equal(['/a']);
    });

    it('gibt nur Bilder weiter, nicht zu große, und fragt nach einem Fehlschlag wieder', async () => {
        const h = holer(200);
        for (const pfad of ['text', 'gross', 'fehlt', 'haengt', 'fehlt']) {
            expect(await h.hole(`${basis}/${pfad}`), pfad).to.equal(undefined);
        }
        expect(anfragen.filter(p => p === '/fehlt')).to.have.length(2);
        expect(log.join()).to.not.contain('/fehlt');
    });

    it('verkleinert bei Emby und nimmt nur http und https ohne Anmeldedaten', () => {
        expect(bildadresse('http://emby:8096/Items/42/Images/Primary')?.search).to.equal('?maxWidth=480&quality=80');
        expect(bildadresse('https://a.de/x.jpg?b=1')?.href).to.equal('https://a.de/x.jpg?b=1');
        for (const falsch of ['', 'kein Link', 'file:///etc/passwd', 'data:image/png;base64,AA', 'http://u:p@a.de/x']) {
            expect(bildadresse(falsch), falsch).to.equal(undefined);
        }
    });

    it('erkennt JPEG, PNG und WebP am Anfang der Daten', () => {
        expect(istBild(JPEG)).to.equal(true);
        expect(istBild(Buffer.from('89504e470d0a1a0a00', 'hex'))).to.equal(true);
        expect(istBild(Buffer.from('RIFF0000WEBPVP8 '))).to.equal(true);
        for (const nein of ['', 'RIFF0000WAVE', '<svg/>']) {
            expect(istBild(Buffer.from(nein))).to.equal(false);
        }
    });
});
