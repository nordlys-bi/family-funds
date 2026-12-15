-- Issue #201: Konto am Plan ("Bezahlt mit" / "Eingang auf") fuers Abhaken mit
-- einem Klick. Keine neue Tabelle, also kein ENABLE ROW LEVEL SECURITY noetig.
ALTER TABLE "FixedCostPlan" ADD COLUMN "accountId" TEXT;
ALTER TABLE "IncomePlan" ADD COLUMN "accountId" TEXT;

ALTER TABLE "FixedCostPlan" ADD CONSTRAINT "FixedCostPlan_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "IncomePlan" ADD CONSTRAINT "IncomePlan_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
