import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Plugin } from 'vite';

const STORAGE_ORIGIN = 'https://firebasestorage.googleapis.com/';
const CACHE_DIR = path.resolve('node_modules/.cache/dev-images');
const STATIC_DIR = path.resolve('static');

async function readOriginal(url: string): Promise<Buffer> {
	if (url.startsWith(STORAGE_ORIGIN)) {
		const response = await fetch(url);
		if (!response.ok) throw new Error(`${response.status} for ${url}`);
		return Buffer.from(await response.arrayBuffer());
	}
	const file = path.join(STATIC_DIR, decodeURIComponent(url));
	if (!url.startsWith('/') || !file.startsWith(STATIC_DIR + path.sep)) {
		throw new Error(`Image not allowed: ${url}`);
	}
	return fs.readFile(file);
}

/**
 * Serves /_vercel/image during `npm run dev`, so local pages get resized images like the live
 * site does. Results are kept in node_modules/.cache; delete that folder to clear them.
 */
export function devImages(): Plugin {
	return {
		name: 'dev-images',
		apply: 'serve',
		configureServer(server) {
			server.middlewares.use('/_vercel/image', async (req, res) => {
				try {
					const params = new URL(req.url ?? '', 'http://localhost').searchParams;
					const url = params.get('url') ?? '';
					const width = Number(params.get('w'));
					const quality = Number(params.get('q'));
					const key = createHash('sha256').update(`${url}|${width}|${quality}`).digest('hex');
					const cached = path.join(CACHE_DIR, `${key}.webp`);

					let image: Buffer | null = await fs.readFile(cached).catch(() => null);
					if (!image) {
						const { default: sharp } = await import('sharp');
						const resized = await sharp(await readOriginal(url))
							.rotate()
							.resize({ width, withoutEnlargement: true })
							.webp({ quality })
							.toBuffer();
						await fs.mkdir(CACHE_DIR, { recursive: true });
						await fs.writeFile(cached, resized);
						image = resized;
					}
					res.setHeader('Content-Type', 'image/webp');
					res.setHeader('Cache-Control', 'max-age=3600');
					res.end(image);
				} catch (error) {
					console.error('Dev image failed:', error);
					res.statusCode = 500;
					res.end();
				}
			});
		}
	};
}
