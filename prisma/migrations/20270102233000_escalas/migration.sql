-- Escalas: quem serve em cada evento, por ministério e função, com a resposta da pessoa.
CREATE TYPE "AssignmentStatus" AS ENUM ('pendente', 'confirmado', 'recusado');

CREATE TABLE "Assignment" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "ministryId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "funcao" TEXT NOT NULL DEFAULT '',
    "observacao" TEXT NOT NULL DEFAULT '',
    "status" "AssignmentStatus" NOT NULL DEFAULT 'pendente',
    "motivo" TEXT NOT NULL DEFAULT '',
    "avisadoEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Assignment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Assignment_eventId_ministryId_memberId_funcao_key" ON "Assignment"("eventId", "ministryId", "memberId", "funcao");
CREATE INDEX "Assignment_churchId_idx" ON "Assignment"("churchId");
CREATE INDEX "Assignment_ministryId_idx" ON "Assignment"("ministryId");
CREATE INDEX "Assignment_memberId_idx" ON "Assignment"("memberId");

ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "Church"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_ministryId_fkey" FOREIGN KEY ("ministryId") REFERENCES "Ministry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
