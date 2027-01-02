-- Aceite dos Termos e da Política de Privacidade, por conta e versão do texto.
CREATE TABLE "TermsAcceptance" (
    "clerkUserId" TEXT NOT NULL,
    "versao" VARCHAR(10) NOT NULL,
    "email" TEXT NOT NULL,
    "aceitoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TermsAcceptance_pkey" PRIMARY KEY ("clerkUserId","versao")
);
