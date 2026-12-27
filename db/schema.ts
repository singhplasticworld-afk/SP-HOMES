import {sql} from "drizzle-orm";
import { sqliteTable,integer,text,primaryKey,uniqueIndex } from "drizzle-orm/sqlite-core";
export const operationsState=sqliteTable("operations_state",{id:integer("id").primaryKey(),revision:integer("revision").notNull(),payload:text("payload").notNull()});
export const distributors=sqliteTable("distributors",{id:text("id").primaryKey(),username:text("username").notNull().unique(),firm:text("firm").notNull(),contact:text("contact").notNull(),city:text("city").notNull(),salt:text("salt").notNull(),passwordHash:text("password_hash").notNull(),status:text("status").notNull(),createdAt:integer("created_at").notNull()});
export const distributorSessions=sqliteTable("distributor_sessions",{tokenHash:text("token_hash").primaryKey(),distributorId:text("distributor_id").notNull().references(()=>distributors.id),expiresAt:integer("expires_at").notNull()});
export const distributorLimits=sqliteTable("distributor_limits",{key:text("key").primaryKey(),window:integer("window").notNull(),attempts:integer("attempts").notNull()});
export const staffAccounts=sqliteTable("staff_accounts",{role:text("role").primaryKey(),username:text("username").notNull().unique(),salt:text("salt").notNull(),passwordHash:text("password_hash").notNull(),status:text("status").notNull(),updatedAt:integer("updated_at").notNull()});
export const staffSessions=sqliteTable("staff_sessions",{tokenHash:text("token_hash").primaryKey(),role:text("role").notNull().references(()=>staffAccounts.role),expiresAt:integer("expires_at").notNull()});
export const sfaSalesmen=sqliteTable("sfa_salesmen",{id:text("id").primaryKey(),distributorId:text("distributor_id").notNull().references(()=>distributors.id),username:text("username").notNull().unique(),name:text("name").notNull(),phone:text("phone").notNull(),territory:text("territory").notNull(),salt:text("salt").notNull(),passwordHash:text("password_hash").notNull(),status:text("status").notNull(),createdAt:integer("created_at").notNull()});
export const sfaSessions=sqliteTable("sfa_sessions",{tokenHash:text("token_hash").primaryKey(),salesmanId:text("salesman_id").notNull().references(()=>sfaSalesmen.id),expiresAt:integer("expires_at").notNull()});
export const sfaRevisions=sqliteTable("sfa_revisions",{distributorId:text("distributor_id").primaryKey().references(()=>distributors.id),revision:integer("revision").notNull()});
export const sfaRecords=sqliteTable("sfa_records",{id:text("id").primaryKey(),distributorId:text("distributor_id").notNull().references(()=>distributors.id),kind:text("kind").notNull(),payload:text("payload").notNull()});

export const adminAccounts=sqliteTable("admin_accounts",{username:text("username").primaryKey(),salt:text("salt").notNull(),passwordHash:text("password_hash").notNull(),updatedAt:integer("updated_at").notNull()});
export const adminSessions=sqliteTable("admin_sessions",{tokenHash:text("token_hash").primaryKey(),username:text("username").notNull().references(()=>adminAccounts.username),expiresAt:integer("expires_at").notNull()});

// Company-payroll secondary sales are isolated from the original distributor SFA.
export const companySalesmen=sqliteTable("company_salesmen",{id:text("id").primaryKey(),username:text("username").notNull().unique(),name:text("name").notNull(),phone:text("phone").notNull(),territory:text("territory").notNull(),salt:text("salt").notNull(),passwordHash:text("password_hash").notNull(),status:text("status").notNull(),assignments:text("assignments").notNull(),policy:text("policy").notNull(),createdAt:integer("created_at").notNull()});
export const companySalesSessions=sqliteTable("company_sales_sessions",{tokenHash:text("token_hash").primaryKey(),salesmanId:text("salesman_id").notNull().references(()=>companySalesmen.id),expiresAt:integer("expires_at").notNull()});
export const companySalesRecords=sqliteTable("company_sales_records",{id:text("id").primaryKey(),kind:text("kind").notNull(),salesmanId:text("salesman_id"),distributorId:text("distributor_id"),date:text("date").notNull(),payload:text("payload").notNull()});
export const companySalesRevision=sqliteTable("company_sales_revision",{id:integer("id").primaryKey(),revision:integer("revision").notNull()});

// Phase 1 planning and analytics settings. No existing records are migrated or rewritten.
export const companySalesPhase1=sqliteTable("company_sales_phase1",{id:text("id").primaryKey(),kind:text("kind").notNull(),payload:text("payload").notNull(),updatedAt:integer("updated_at").notNull()});

// Phase 2 field-service requests and order fulfilment history; no backfill.
export const companySalesPhase2=sqliteTable("company_sales_phase2",{id:text("id").primaryKey(),kind:text("kind").notNull(),payload:text("payload").notNull(),updatedAt:integer("updated_at").notNull()});

// Read-only migrated history: never included in live company sales or factory balances.
export const bizomHistory=sqliteTable("bizom_history",{id:text("id").primaryKey(),kind:text("kind").notNull(),date:text("date").notNull(),outletId:text("outlet_id").notNull(),refId:text("ref_id").notNull(),skuCode:text("sku_code").notNull(),quantity:integer("quantity").notNull(),searchText:text("search_text").notNull(),payload:text("payload").notNull()});

// Additive mapping only; archive rows and account rows remain unchanged.
export const bizomMapping=sqliteTable("bizom_mapping",{kind:text("kind").notNull(),sourceId:text("source_id").notNull(),targetId:text("target_id").notNull(),updatedAt:integer("updated_at").notNull()},t=>[primaryKey({columns:[t.kind,t.sourceId,t.targetId]}),uniqueIndex("bizom_mapping_single").on(t.kind,t.sourceId).where(sql`kind IN ('distributor','item')`)]);

// Tally ledger master import: new tables only. Existing distributor accounts remain independent.
export const tallyDebtorMaster=sqliteTable("tally_debtor_master",{id:text("id").primaryKey(),companyKey:text("company_key").notNull(),ledgerKey:text("ledger_key").notNull(),guidKey:text("guid_key").notNull(),payload:text("payload").notNull(),importedAt:integer("imported_at").notNull()},t=>[uniqueIndex("tally_debtor_company_ledger").on(t.companyKey,t.ledgerKey),uniqueIndex("tally_debtor_company_guid").on(t.companyKey,t.guidKey).where(sql`guid_key <> ''`)]);
export const tallyDebtorLinks=sqliteTable("tally_debtor_links",{debtorId:text("debtor_id").primaryKey().references(()=>tallyDebtorMaster.id),distributorId:text("distributor_id").notNull().unique().references(()=>distributors.id),linkedAt:integer("linked_at").notNull()});

// Read-only Tally billed-quantity reconciliation. No accounting or stock writes.
export const tallyInvoiceConnector=sqliteTable("tally_invoice_connector",{id:integer("id").primaryKey(),company:text("company").notNull(),tokenHash:text("token_hash").notNull(),requestedAt:integer("requested_at").notNull(),updatedAt:integer("updated_at").notNull()});
export const tallyInvoiceSnapshots=sqliteTable("tally_invoice_snapshots",{company:text("company").notNull(),month:text("month").notNull(),through:text("through").notNull(),receivedAt:integer("received_at").notNull(),payload:text("payload").notNull()},t=>[primaryKey({columns:[t.company,t.month]})]);
