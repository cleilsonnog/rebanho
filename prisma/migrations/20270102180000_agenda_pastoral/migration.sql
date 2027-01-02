-- Agenda pastoral: visitas e atendimentos no gabinete marcados para depois. O que já aconteceu continua em "Visit".

CREATE TYPE "TipoAtendimento" AS ENUM ('visita', 'gabinete');

ALTER TABLE "Visit" ADD COLUMN "tipo" "TipoAtendimento" NOT NULL DEFAULT 'visita';

CREATE TABLE "Appointment" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "tipo" "TipoAtendimento" NOT NULL,
    "data" DATE NOT NULL,
    "hora" VARCHAR(5) NOT NULL DEFAULT '',
    "responsavel" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "observacao" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Appointment_churchId_data_idx" ON "Appointment"("churchId", "data");

ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "Church"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- As "próximas visitas" já combinadas entram na agenda, sem hora.
INSERT INTO "Appointment" ("id", "churchId", "memberId", "tipo", "data", "responsavel", "motivo")
SELECT DISTINCT ON (v."memberId", v."proximaVisita") gen_random_uuid()::text, v."churchId", v."memberId", 'visita', v."proximaVisita", v."responsavel", v."motivo"
FROM "Visit" v
WHERE v."proximaVisita" >= CURRENT_DATE
ORDER BY v."memberId", v."proximaVisita", v."data" DESC;
