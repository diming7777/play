import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const dataDirectoryPath = path.resolve(process.cwd(), 'data');
const databaseFilePath = path.join(dataDirectoryPath, 'app.db');

function ensureDataDirectoryExists(): void {
	if (!fs.existsSync(dataDirectoryPath)) {
		fs.mkdirSync(dataDirectoryPath, { recursive: true });
	}
}

ensureDataDirectoryExists();

export const db = new Database(databaseFilePath);

export function initializeSchema(): void {
	db.exec(`
		CREATE TABLE IF NOT EXISTS tenants (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			subdomain TEXT NOT NULL UNIQUE,
			password_hash TEXT NOT NULL,
			created_at TEXT NOT NULL
		);
		CREATE INDEX IF NOT EXISTS idx_tenants_subdomain ON tenants(subdomain);
	`);
}


