-- AlterTable
ALTER TABLE "Pc" ADD COLUMN "macAddress" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Pc_macAddress_key" ON "Pc"("macAddress");

-- AlterTable
ALTER TABLE "LessonBlock" ADD COLUMN "presentationPath" TEXT;
ALTER TABLE "LessonBlock" ADD COLUMN "presentationPdfPath" TEXT;