"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.findTenantBySubdomain = findTenantBySubdomain;
exports.createTenant = createTenant;
exports.verifyTenantPassword = verifyTenantPassword;
exports.isValidSubdomainCandidate = isValidSubdomainCandidate;
exports.generateRandomPassword = generateRandomPassword;
const db_1 = require("./db");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
function findTenantBySubdomain(subdomain) {
    const stmt = db_1.db.prepare(`SELECT id, subdomain, password_hash, created_at FROM tenants WHERE subdomain = ? LIMIT 1`);
    const row = stmt.get(subdomain);
    if (!row)
        return undefined;
    return row;
}
function createTenant(subdomain, plainPassword) {
    const passwordHash = bcryptjs_1.default.hashSync(plainPassword, 10);
    const nowIso = new Date().toISOString();
    const stmt = db_1.db.prepare(`INSERT INTO tenants (subdomain, password_hash, created_at) VALUES (?, ?, ?)`);
    const info = stmt.run(subdomain, passwordHash, nowIso);
    return {
        id: Number(info.lastInsertRowid),
        subdomain,
        password_hash: passwordHash,
        created_at: nowIso,
    };
}
function verifyTenantPassword(subdomain, plainPassword) {
    const tenant = findTenantBySubdomain(subdomain);
    if (!tenant)
        return false;
    return bcryptjs_1.default.compareSync(plainPassword, tenant.password_hash);
}
function isValidSubdomainCandidate(prefix) {
    // 3-63 chars, lowercase letters, digits, hyphen; cannot start/end with hyphen
    return /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/.test(prefix);
}
function generateRandomPassword(length = 12) {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*';
    let result = '';
    for (let i = 0; i < length; i += 1) {
        result += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return result;
}
//# sourceMappingURL=tenantService.js.map