-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Lead" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "company" TEXT NOT NULL,
    "ownerName" TEXT,
    "phone" VARCHAR(20),
    "phone2" VARCHAR(20),
    "email" TEXT,
    "state" VARCHAR(2),
    "city" TEXT,
    "zip" VARCHAR(10),
    "timezone" VARCHAR(5),
    "dotNumber" VARCHAR(12),
    "mcNumber" VARCHAR(12),
    "trucks" INTEGER,
    "equipment" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "cargo" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "authorityStatus" VARCHAR(12),
    "authorityDate" TIMESTAMP(3),
    "source" VARCHAR(12),
    "stage" VARCHAR(16) NOT NULL DEFAULT 'prospect',
    "status" VARCHAR(12) NOT NULL DEFAULT 'new',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "note" TEXT,
    "owner" TEXT,
    "sequenceId" VARCHAR(40),
    "sequenceName" TEXT,
    "sequenceStart" TIMESTAMP(3),
    "stepIndex" INTEGER NOT NULL DEFAULT 0,
    "stepLabel" VARCHAR(40),
    "nextDueAt" TIMESTAMP(3),
    "callCount" INTEGER NOT NULL DEFAULT 0,
    "connectCount" INTEGER NOT NULL DEFAULT 0,
    "emailCount" INTEGER NOT NULL DEFAULT 0,
    "lastCallAt" TIMESTAMP(3),
    "lastDisposition" VARCHAR(24),
    "lastActivityAt" TIMESTAMP(3),
    "followUpAt" TIMESTAMP(3),
    "followUpPriority" VARCHAR(8),
    "followUpNotified" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Activity" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "type" VARCHAR(12) NOT NULL,
    "by" TEXT,
    "disposition" VARCHAR(24),
    "connected" BOOLEAN NOT NULL DEFAULT false,
    "subject" TEXT,
    "body" TEXT,
    "note" TEXT,
    "number" VARCHAR(20),

    CONSTRAINT "Activity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Lead_dotNumber_key" ON "Lead"("dotNumber");

-- CreateIndex
CREATE INDEX "Lead_stage_idx" ON "Lead"("stage");

-- CreateIndex
CREATE INDEX "Lead_state_idx" ON "Lead"("state");

-- CreateIndex
CREATE INDEX "Lead_nextDueAt_idx" ON "Lead"("nextDueAt");

-- CreateIndex
CREATE INDEX "Lead_followUpAt_idx" ON "Lead"("followUpAt");

-- CreateIndex
CREATE INDEX "Lead_mcNumber_idx" ON "Lead"("mcNumber");

-- CreateIndex
CREATE INDEX "Lead_updatedAt_idx" ON "Lead"("updatedAt");

-- CreateIndex
CREATE INDEX "Activity_leadId_at_idx" ON "Activity"("leadId", "at");

-- CreateIndex
CREATE INDEX "Activity_at_idx" ON "Activity"("at");

-- CreateIndex
CREATE INDEX "Activity_type_idx" ON "Activity"("type");

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

