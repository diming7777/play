"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.db = void 0;
exports.initializeSchema = initializeSchema;
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const dataDirectoryPath = path_1.default.resolve(process.cwd(), 'data');
const databaseFilePath = path_1.default.join(dataDirectoryPath, 'app.db');
function ensureDataDirectoryExists() {
    if (!fs_1.default.existsSync(dataDirectoryPath)) {
        fs_1.default.mkdirSync(dataDirectoryPath, { recursive: true });
    }
}
ensureDataDirectoryExists();
exports.db = new better_sqlite3_1.default(databaseFilePath);
function initializeSchema() {
    exports.db.exec(`
		CREATE TABLE IF NOT EXISTS tenants (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			subdomain TEXT NOT NULL UNIQUE,
			password_hash TEXT NOT NULL,
			created_at TEXT NOT NULL
		);
		CREATE INDEX IF NOT EXISTS idx_tenants_subdomain ON tenants(subdomain);
	`);
}
//# sourceMappingURL=db.js.map