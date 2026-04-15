import 'dotenv/config';
import express from 'express';
import session from 'express-session';
import path from 'path';

import { initializeSchema } from './db';
import { tenantResolverMiddleware } from './middleware/tenant';
import {
	createTenant,
	findTenantBySubdomain,
	isValidSubdomainCandidate,
	generateRandomPassword,
	verifyTenantPassword,
} from './tenantService';

const app = express();

// Initialize database schema
initializeSchema();

// Express settings
app.set('view engine', 'ejs');
app.set('views', path.resolve(process.cwd(), 'views'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

const sessionSecret = process.env.SESSION_SECRET || 'dev-secret-change-me';
const baseDomain = (process.env.BASE_DOMAIN || '').toLowerCase().trim();

app.use(
	session({
		secret: sessionSecret,
		resave: false,
		saveUninitialized: false,
		cookie: {
			// For production under HTTPS, set secure: true and provide a proper domain
			secure: false,
			sameSite: 'lax',
		},
	})
);

// Attach tenant resolver
app.use(tenantResolverMiddleware);

// Helpers
function requireTenant(req: express.Request, res: express.Response, next: express.NextFunction): void {
	if (!req.tenantSubdomain) {
		res.redirect('/');
		return;
	}
	next();
}

function isLoggedInForTenant(req: express.Request, subdomain: string): boolean {
	const authenticatedTenants = (req.session as any).authenticatedTenants as Record<string, boolean> | undefined;
	return Boolean(authenticatedTenants && authenticatedTenants[subdomain]);
}

function markLoggedInForTenant(req: express.Request, subdomain: string): void {
	if (!(req.session as any).authenticatedTenants) {
		(req.session as any).authenticatedTenants = {} as Record<string, boolean>;
	}
	(req.session as any).authenticatedTenants[subdomain] = true;
}

// Base domain: home + tenant creation
app.get('/', (req, res) => {
	if (!(req as any).isBaseDomain) {
		// If user hits a subdomain without login route, redirect appropriately
		res.redirect('/login');
		return;
	}
	res.render('base/home', { baseDomain });
});

app.post('/tenants', (req, res) => {
	if (!(req as any).isBaseDomain) {
		res.status(400).send('只能在主域创建租户');
		return;
	}
	const prefix = String(req.body.prefix || '').toLowerCase().trim();
	if (!isValidSubdomainCandidate(prefix)) {
		res.status(400).render('base/home', { baseDomain, error: '子域前缀不合法（要求 3-63 位，小写字母/数字/中划线，且不以中划线开头或结尾）' });
		return;
	}
	if (findTenantBySubdomain(prefix)) {
		res.status(409).render('base/home', { baseDomain, error: '子域已存在，请更换前缀' });
		return;
	}
	const password = generateRandomPassword();
	createTenant(prefix, password);
	const domain = baseDomain ? `${prefix}.${baseDomain}` : `${prefix}.example.com`;
	res.status(201).render('base/success', { baseDomain, subdomain: prefix, domain, password });
});

// Optional: check API
app.get('/check', (req, res) => {
	const prefix = String(req.query.prefix || '').toLowerCase().trim();
	if (!prefix) {
		res.json({ ok: false, reason: 'missing_prefix' });
		return;
	}
	const exists = Boolean(findTenantBySubdomain(prefix));
	res.json({ ok: true, exists });
});

// Tenant routes
app.get('/login', requireTenant, (req, res) => {
	const subdomain = req.tenantSubdomain as string;
	if (!findTenantBySubdomain(subdomain)) {
		res.status(404).send('租户不存在');
		return;
	}
	if (isLoggedInForTenant(req, subdomain)) {
		res.redirect('/dashboard');
		return;
	}
	res.render('tenant/login', { subdomain, baseDomain });
});

app.post('/login', requireTenant, (req, res) => {
	const subdomain = req.tenantSubdomain as string;
	const password = String(req.body.password || '');
	if (!findTenantBySubdomain(subdomain)) {
		res.status(404).send('租户不存在');
		return;
	}
	if (!verifyTenantPassword(subdomain, password)) {
		res.status(401).render('tenant/login', { subdomain, baseDomain, error: '密码错误' });
		return;
	}
	markLoggedInForTenant(req, subdomain);
	res.redirect('/dashboard');
});

app.get('/dashboard', requireTenant, (req, res) => {
	const subdomain = req.tenantSubdomain as string;
	if (!isLoggedInForTenant(req, subdomain)) {
		res.redirect('/login');
		return;
	}
	res.render('tenant/dashboard', { subdomain, baseDomain });
});

app.post('/logout', requireTenant, (req, res) => {
	req.session.destroy(() => {
		res.redirect('/login');
	});
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => {
	// eslint-disable-next-line no-console
	console.log(`Server running on http://localhost:${port}`);
	if (baseDomain) {
		// eslint-disable-next-line no-console
		console.log(`Base domain: ${baseDomain}. Try https://${baseDomain} or http://${baseDomain}:${port}`);
	}
});


