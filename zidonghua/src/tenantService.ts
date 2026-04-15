import { db } from './db';
import bcrypt from 'bcryptjs';

export interface TenantRecord {
	id: number;
	subdomain: string;
	password_hash: string;
	created_at: string;
}

export function findTenantBySubdomain(subdomain: string): TenantRecord | undefined {
	const stmt = db.prepare(
		`SELECT id, subdomain, password_hash, created_at FROM tenants WHERE subdomain = ? LIMIT 1`
	);
	const row = stmt.get(subdomain);
	if (!row) return undefined;
	return row as TenantRecord;
}

export function createTenant(subdomain: string, plainPassword: string): TenantRecord {
	const passwordHash = bcrypt.hashSync(plainPassword, 10);
	const nowIso = new Date().toISOString();
	const stmt = db.prepare(
		`INSERT INTO tenants (subdomain, password_hash, created_at) VALUES (?, ?, ?)`
	);
	const info = stmt.run(subdomain, passwordHash, nowIso);
	return {
		id: Number(info.lastInsertRowid),
		subdomain,
		password_hash: passwordHash,
		created_at: nowIso,
	};
}

export function verifyTenantPassword(subdomain: string, plainPassword: string): boolean {
	const tenant = findTenantBySubdomain(subdomain);
	if (!tenant) return false;
	return bcrypt.compareSync(plainPassword, tenant.password_hash);
}

export function isValidSubdomainCandidate(prefix: string): boolean {
	// 3-63 chars, lowercase letters, digits, hyphen; cannot start/end with hyphen
	return /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/.test(prefix);
}

export function generateRandomPassword(length = 12): string {
	const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*';
	let result = '';
	for (let i = 0; i < length; i += 1) {
		result += alphabet[Math.floor(Math.random() * alphabet.length)];
	}
	return result;
}


