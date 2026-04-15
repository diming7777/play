"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const express_1 = __importDefault(require("express"));
const express_session_1 = __importDefault(require("express-session"));
const path_1 = __importDefault(require("path"));
const db_1 = require("./db");
const tenant_1 = require("./middleware/tenant");
const tenantService_1 = require("./tenantService");
const app = (0, express_1.default)();
// Initialize database schema
(0, db_1.initializeSchema)();
// Express settings
app.set('view engine', 'ejs');
app.set('views', path_1.default.resolve(process.cwd(), 'views'));
app.use(express_1.default.urlencoded({ extended: true }));
app.use(express_1.default.json());
const sessionSecret = process.env.SESSION_SECRET || 'dev-secret-change-me';
const baseDomain = (process.env.BASE_DOMAIN || '').toLowerCase().trim();
app.use((0, express_session_1.default)({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
        // For production under HTTPS, set secure: true and provide a proper domain
        secure: false,
        sameSite: 'lax',
    },
}));
// Attach tenant resolver
app.use(tenant_1.tenantResolverMiddleware);
// Helpers
function requireTenant(req, res, next) {
    if (!req.tenantSubdomain) {
        res.redirect('/');
        return;
    }
    next();
}
function isLoggedInForTenant(req, subdomain) {
    const authenticatedTenants = req.session.authenticatedTenants;
    return Boolean(authenticatedTenants && authenticatedTenants[subdomain]);
}
function markLoggedInForTenant(req, subdomain) {
    if (!req.session.authenticatedTenants) {
        req.session.authenticatedTenants = {};
    }
    req.session.authenticatedTenants[subdomain] = true;
}
// Base domain: home + tenant creation
app.get('/', (req, res) => {
    if (!req.isBaseDomain) {
        // If user hits a subdomain without login route, redirect appropriately
        res.redirect('/login');
        return;
    }
    res.render('base/home', { baseDomain });
});
app.post('/tenants', (req, res) => {
    if (!req.isBaseDomain) {
        res.status(400).send('只能在主域创建租户');
        return;
    }
    const prefix = String(req.body.prefix || '').toLowerCase().trim();
    if (!(0, tenantService_1.isValidSubdomainCandidate)(prefix)) {
        res.status(400).render('base/home', { baseDomain, error: '子域前缀不合法（要求 3-63 位，小写字母/数字/中划线，且不以中划线开头或结尾）' });
        return;
    }
    if ((0, tenantService_1.findTenantBySubdomain)(prefix)) {
        res.status(409).render('base/home', { baseDomain, error: '子域已存在，请更换前缀' });
        return;
    }
    const password = (0, tenantService_1.generateRandomPassword)();
    (0, tenantService_1.createTenant)(prefix, password);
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
    const exists = Boolean((0, tenantService_1.findTenantBySubdomain)(prefix));
    res.json({ ok: true, exists });
});
// Tenant routes
app.get('/login', requireTenant, (req, res) => {
    const subdomain = req.tenantSubdomain;
    if (!(0, tenantService_1.findTenantBySubdomain)(subdomain)) {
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
    const subdomain = req.tenantSubdomain;
    const password = String(req.body.password || '');
    if (!(0, tenantService_1.findTenantBySubdomain)(subdomain)) {
        res.status(404).send('租户不存在');
        return;
    }
    if (!(0, tenantService_1.verifyTenantPassword)(subdomain, password)) {
        res.status(401).render('tenant/login', { subdomain, baseDomain, error: '密码错误' });
        return;
    }
    markLoggedInForTenant(req, subdomain);
    res.redirect('/dashboard');
});
app.get('/dashboard', requireTenant, (req, res) => {
    const subdomain = req.tenantSubdomain;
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
//# sourceMappingURL=index.js.map