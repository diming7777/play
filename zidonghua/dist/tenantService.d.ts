export interface TenantRecord {
    id: number;
    subdomain: string;
    password_hash: string;
    created_at: string;
}
export declare function findTenantBySubdomain(subdomain: string): TenantRecord | undefined;
export declare function createTenant(subdomain: string, plainPassword: string): TenantRecord;
export declare function verifyTenantPassword(subdomain: string, plainPassword: string): boolean;
export declare function isValidSubdomainCandidate(prefix: string): boolean;
export declare function generateRandomPassword(length?: number): string;
//# sourceMappingURL=tenantService.d.ts.map