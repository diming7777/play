"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.tenantResolverMiddleware = tenantResolverMiddleware;
function extractHostname(hostHeaderValue) {
    if (!hostHeaderValue)
        return null;
    // Remove port if present
    const value = hostHeaderValue.split(':')[0];
    return value ? value.toLowerCase() : null;
}
function tenantResolverMiddleware(req, _res, next) {
    const baseDomain = (process.env.BASE_DOMAIN || '').toLowerCase().trim();
    const host = extractHostname(req.headers.host);
    let subdomain = null;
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
    req.tenantSubdomain = subdomain;
    req.isBaseDomain = isBase;
    next();
}
//# sourceMappingURL=tenant.js.map