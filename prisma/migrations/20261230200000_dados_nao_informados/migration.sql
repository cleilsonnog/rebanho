-- Dados que a lista da igreja nem sempre traz ficam vazios, em vez de receber um valor inventado.
ALTER TABLE "Member" ALTER COLUMN "sexo" DROP NOT NULL,
ALTER COLUMN "nascimento" DROP NOT NULL,
ALTER COLUMN "membroDesde" DROP NOT NULL,
ALTER COLUMN "estadoCivil" DROP NOT NULL,
ALTER COLUMN "estadoCivil" DROP DEFAULT;
