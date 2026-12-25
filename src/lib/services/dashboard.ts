import type Database from "better-sqlite3";
import { todayIST } from "../dates";
import type { AuditLog } from "../types";
import { getRecentAudit } from "./audit";

export type DashboardData = {
  today: string;
  products: { active: number; inactive: number; total: number };
  customers: { active: number; inactive: number; total: number };
  customerPrices: { effectiveToday: number; scheduled: number; history: number };
  users: { total: number; active: number };
  recentAudit: AuditLog[];
};

export function getDashboardData(db: Database.Database): DashboardData {
  const today = todayIST();

  const productCounts = db
    .prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active
       FROM products`,
    )
    .get() as { total: number; active: number | null };

  const customerCounts = db
    .prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active
       FROM customers`,
    )
    .get() as { total: number; active: number | null };

  const priceCounts = db
    .prepare(
      `SELECT
         SUM(CASE WHEN effective_from <= @today AND (effective_to IS NULL OR effective_to > @today) THEN 1 ELSE 0 END) AS effectiveToday,
         SUM(CASE WHEN effective_from > @today AND effective_to IS NULL THEN 1 ELSE 0 END) AS scheduled,
         SUM(CASE WHEN effective_to IS NOT NULL THEN 1 ELSE 0 END) AS history
       FROM customer_prices`,
    )
    .get({ today }) as {
    effectiveToday: number | null;
    scheduled: number | null;
    history: number | null;
  };

  const userCounts = db
    .prepare(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active FROM users`,
    )
    .get() as { total: number; active: number | null };

  const productsActive = productCounts.active ?? 0;
  const customersActive = customerCounts.active ?? 0;

  return {
    today,
    products: { active: productsActive, inactive: productCounts.total - productsActive, total: productCounts.total },
    customers: { active: customersActive, inactive: customerCounts.total - customersActive, total: customerCounts.total },
    customerPrices: {
      effectiveToday: priceCounts.effectiveToday ?? 0,
      scheduled: priceCounts.scheduled ?? 0,
      history: priceCounts.history ?? 0,
    },
    users: { total: userCounts.total, active: userCounts.active ?? 0 },
    recentAudit: getRecentAudit(db, 7),
  };
}
