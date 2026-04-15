import type { Request, Response, NextFunction } from 'express';

function extractHostname(hostHeaderValue: string | undefined): string | null {
	if (!hostHeaderValue) return null;
	// Remove port if present
	const value = hostHeaderValue.split(':')[0];
	return value ? value.toLowerCase() : null;
}

export function tenantResolverMiddleware(req: Request, _res: Response, next: NextFunction): void {
	const baseDomain = (process.env.BASE_DOMAIN || '').toLowerCase().trim();
	const host = extractHostname(req.headers.host);

	let subdomain: string | null = null;
	let isBase = true;

	if (host && baseDomain && (host === baseDomain || host.endsWith('.' + baseDomain))) {
		isBase = host === baseDomain;
		if (!isBase) {
			const suffix = '.' + baseDomain;
			subdomain = host.slice(0, -suffix.length);
		}
	}

	// Local development fallback: allow ?sub=xxx to emulate subdomain
	if (!subdomain && typeof req.query.sub === 'string' && req.query.sub.trim() !== '') {
		subdomain = req.query.sub.trim().toLowerCase();
		isBase = false;
	}

	(req as any).tenantSubdomain = subdomain;
	(req as any).isBaseDomain = isBase;

	next();
}

declare module 'express-serve-static-core' {
	interface Request {
		tenantSubdomain?: string | null;
		isBaseDomain?: boolean;
	}
}


