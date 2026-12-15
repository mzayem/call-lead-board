-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "segment" INTEGER,
ADD COLUMN     "leadType" VARCHAR(80),
ADD COLUMN     "priority" VARCHAR(8),
ADD COLUMN     "score" INTEGER,
ADD COLUMN     "opener" TEXT,
ADD COLUMN     "talkingPoint" TEXT,
ADD COLUMN     "hauling" TEXT,
ADD COLUMN     "drivers" INTEGER,
ADD COLUMN     "milesReported" TEXT,
ADD COLUMN     "watchOuts" TEXT,
ADD COLUMN     "address" TEXT;

-- CreateIndex
CREATE INDEX "Lead_priority_score_idx" ON "Lead"("priority", "score");
