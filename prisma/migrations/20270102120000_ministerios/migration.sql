-- Ministérios de verdade (antes eram só marcações na ficha) e eventos que se repetem.
-- A coluna "Member"."ministerios" continua, sem uso, para dar para voltar à versão anterior.

CREATE TABLE "Ministry" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT NOT NULL DEFAULT '',
    "funcoes" TEXT[],
    "congregationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Ministry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MinistryMember" (
    "ministryId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "lider" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "MinistryMember_pkey" PRIMARY KEY ("ministryId","memberId")
);

ALTER TABLE "Event" ADD COLUMN "serieId" TEXT;

CREATE UNIQUE INDEX "Ministry_churchId_nome_key" ON "Ministry"("churchId", "nome");
CREATE INDEX "MinistryMember_memberId_idx" ON "MinistryMember"("memberId");
CREATE INDEX "Event_serieId_idx" ON "Event"("serieId");

ALTER TABLE "Ministry" ADD CONSTRAINT "Ministry_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "Church"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Ministry" ADD CONSTRAINT "Ministry_congregationId_fkey" FOREIGN KEY ("congregationId") REFERENCES "Congregation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MinistryMember" ADD CONSTRAINT "MinistryMember_ministryId_fkey" FOREIGN KEY ("ministryId") REFERENCES "Ministry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MinistryMember" ADD CONSTRAINT "MinistryMember_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Cada marcação das fichas vira um ministério da igreja toda ("louvor" e "Louvor" são o mesmo), com as mesmas pessoas.
INSERT INTO "Ministry" ("id", "churchId", "nome", "funcoes")
SELECT DISTINCT ON (m."churchId", lower(btrim(x.nome))) gen_random_uuid()::text, m."churchId", btrim(x.nome), ARRAY[]::TEXT[]
FROM "Member" m CROSS JOIN LATERAL unnest(m."ministerios") AS x(nome)
WHERE btrim(x.nome) <> ''
ORDER BY m."churchId", lower(btrim(x.nome)), btrim(x.nome);

INSERT INTO "MinistryMember" ("ministryId", "memberId")
SELECT DISTINCT mi."id", m."id"
FROM "Member" m CROSS JOIN LATERAL unnest(m."ministerios") AS x(nome)
JOIN "Ministry" mi ON mi."churchId" = m."churchId" AND lower(mi."nome") = lower(btrim(x.nome));
