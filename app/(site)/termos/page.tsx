import Link from "next/link"

import { contatoWhatsApp, RESPONSAVEL } from "@/lib/contato"
import { formatDateLong, whatsappLink } from "@/lib/format"
import { VERSAO_TERMOS } from "@/lib/termos-versao"

import { DIAS_TOLERANCIA } from "@/lib/planos"

export const metadata = { title: "Termos de Serviço e Responsabilidade" }

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="pt-4 text-xl font-semibold text-foreground">{titulo}</h2>
      {children}
    </section>
  )
}

export default function TermosPage() {
  const contato = contatoWhatsApp()
  return (
    <article className="mx-auto max-w-3xl space-y-4 px-4 py-16 text-muted-foreground">
      <h1 className="text-4xl font-semibold text-foreground">Termos de Serviço e Responsabilidade</h1>
      <p className="text-sm">Última atualização: {formatDateLong(VERSAO_TERMOS)}</p>
      <p>
        Estes termos valem para a igreja que contrata o Cada Ovelha e para todas as pessoas que ela convida a usar o
        sistema. No primeiro acesso, cada pessoa marca que leu e aceita estes termos e que leu a{" "}
        <Link href="/privacidade" className="text-primary underline">Política de Privacidade</Link>.
      </p>

      <Secao titulo="1. Quem é responsável pelos dados">
        <p>
          Pela Lei Geral de Proteção de Dados (Lei 13.709/2018), a <strong>igreja é a controladora</strong> dos dados
          dos seus membros: é ela quem decide o que cadastrar e para quê. O <strong>Cada Ovelha é o operador</strong>:
          guarda e processa esses dados apenas para prestar o serviço, conforme as instruções da igreja.
        </p>
        <p>
          O Cada Ovelha é oferecido por <strong>{RESPONSAVEL.nome}</strong>, pessoa física, que responde por ele. Contato:{" "}
          <a href={`mailto:${RESPONSAVEL.email}`} className="text-primary underline">{RESPONSAVEL.email}</a>.
        </p>
      </Secao>

      <Secao titulo="2. Responsabilidades da igreja">
        <ul className="ml-5 list-disc space-y-2">
          <li>Ter base legal para tratar os dados dos membros, como o consentimento de cada pessoa, lembrando que a fé religiosa é dado pessoal sensível.</li>
          <li>Cadastrar dados de crianças e adolescentes somente com o consentimento de um dos pais ou responsável, conforme o art. 14 da LGPD.</li>
          <li>Cadastrar apenas o necessário para a gestão da igreja e manter as informações corretas e atualizadas.</li>
          <li>
            Escolher quem acessa o sistema e com qual função (administrador, secretaria, tesouraria, pastor ou líder de célula ou de ministério), e
            desativar ou remover o acesso de quem deixar a função. Tudo o que um usuário convidado faz é de
            responsabilidade da igreja.
          </li>
          <li>Proteger o e-mail usado para entrar, não repassar o código de acesso e não compartilhar contas entre pessoas.</li>
          <li>Atender os pedidos dos membros sobre os próprios dados (acesso, correção, exclusão e portabilidade).</li>
          <li>Responder pelo conteúdo das mensagens enviadas aos membros, inclusive pelo WhatsApp, e enviá-las somente a quem concordou em recebê-las.</li>
        </ul>
      </Secao>

      <Secao titulo="3. Responsabilidades do Cada Ovelha">
        <ul className="ml-5 list-disc space-y-2">
          <li>Usar os dados somente para prestar o serviço, sem vendê-los nem compartilhá-los para outras finalidades.</li>
          <li>Manter os dados de cada igreja isolados, de modo que uma igreja nunca veja nem altere os dados de outra.</li>
          <li>Aplicar o controle de acesso por função no servidor: cada usuário só vê e altera o que a sua função permite.</li>
          <li>Usar conexão criptografada e validar no servidor todas as informações enviadas.</li>
          <li>Avisar a igreja, em prazo razoável, sobre qualquer incidente de segurança que afete os dados dela.</li>
        </ul>
      </Secao>

      <Secao titulo="4. Contas e acesso">
        <p>
          Quem cria a conta da igreja se torna o administrador. Somente o administrador convida usuários, define funções
          e altera os dados da igreja. O login é feito por um provedor especializado em autenticação (Clerk), com um
          código enviado ao e-mail ou com a conta Google, sem senha.
        </p>
        <p>
          Podemos bloquear ou apagar uma igreja cadastrada indevidamente, por exemplo por quem usa o nome de uma igreja sem
          autorização. Enquanto estiver bloqueada, ninguém da equipe nem do portal entra, e os dados ficam guardados.
        </p>
      </Secao>

      <Secao titulo="5. WhatsApp">
        <p>
          Hoje, as mensagens são enviadas por quem clica, no próprio WhatsApp. A conexão com o número da igreja ainda não está
          disponível; quando estiver, vale o seguinte. Conexões feitas por QR Code não são oficiais do
          WhatsApp, e o número pode ser bloqueado pela Meta. A igreja assume esse risco ao conectar o número. Para
          igrejas que precisam de estabilidade, recomendamos a API oficial.
        </p>
      </Secao>

      <Secao titulo="6. Planos, limite de membros e cancelamento">
        <p>
          O plano Semente é gratuito, sem prazo, para igrejas com até 100 membros ativos. Os planos pagos são mensais ou
          anuais, mudam apenas o limite de membros ativos e estão descritos na{" "}
          <Link href="/#precos" className="text-primary underline">página de preços</Link>.
        </p>
        <p>
          Se a igreja passar do limite do plano, nenhum dado é apagado nem bloqueado. Ela tem {DIAS_TOLERANCIA} dias para escolher outro
          plano; depois disso, só o cadastro de novos membros ativos fica suspenso até a escolha.
        </p>
        <p>
          O plano pago é contratado pelo nosso WhatsApp, com pagamento por Pix, e vale pelo período pago. Não há cobrança
          automática.
        </p>
        <p>
          Não há fidelidade nem multa. O plano pago que não for renovado volta para o Semente, com os dados mantidos. A
          qualquer momento, o administrador pode baixar os dados em Configurações › Dados. Se a igreja
          pedir o encerramento da conta, os dados ficam disponíveis para exportação por 30 dias e depois são excluídos. As
          cópias de segurança que ainda os contêm são apagadas em cerca de um mês.
        </p>
        <p>
          Contribuições de apoio ao Cada Ovelha são voluntárias, destinam-se ao desenvolvimento do sistema e não alteram o
          plano nem dão acesso a funções.
        </p>
      </Secao>

      <Secao titulo="7. Disponibilidade e alterações">
        <p>
          Fazemos o possível para manter o serviço disponível, mas podem ocorrer interrupções para manutenção ou por falhas
          de terceiros. Se estes termos mudarem, cada pessoa precisa aceitar a versão nova para continuar usando, e avisaremos o administrador da igreja antes que as mudanças entrem em
          vigor.
        </p>
        <p>
          Dúvidas sobre estes termos: <a href={`mailto:${RESPONSAVEL.email}`} className="text-primary underline">{RESPONSAVEL.email}</a>
          {contato ? (
            <>
              {" "}ou{" "}
              <a href={whatsappLink(contato)} target="_blank" rel="noreferrer" className="text-primary underline">WhatsApp do Cada Ovelha</a>
            </>
          ) : null}
          .
        </p>
      </Secao>
    </article>
  )
}
