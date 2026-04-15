import type { Request, Response, NextFunction } from 'express';
export declare function tenantResolverMiddleware(req: Request, _res: Response, next: NextFunction): void;
declare module 'express-serve-static-core' {
    interface Request {
        tenantSubdomain?: string | null;
        isBaseDomain?: boolean;
    }
}
//# sourceMappingURL=tenant.d.ts.map