declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    OWNER_EMAIL?: string;
    ADMIN_INITIAL_PASSWORD_HASH?: string;
    BIZOM_TEAM_PROVISION?: string;
    DISTRIBUTOR_PROVISION?: string;
    BUCKET?: R2Bucket;
  }
}
