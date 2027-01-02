-- Quem já foi avisado da visita ou do gabinete: quando e por quem da equipe.
ALTER TABLE "Appointment" ADD COLUMN "avisadoEm" TIMESTAMP(3), ADD COLUMN "avisadoPor" TEXT;
