-- CreateEnum
CREATE TYPE "Plano" AS ENUM ('semente', 'broto', 'arvore', 'floresta');

-- AlterTable
ALTER TABLE "Church" ADD COLUMN     "limiteDesde" TIMESTAMP(3),
ADD COLUMN     "plano" "Plano" NOT NULL DEFAULT 'semente',
ADD COLUMN     "planoAte" TIMESTAMP(3);
